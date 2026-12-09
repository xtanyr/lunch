import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const activeProcesses: ChildProcess[] = [];
const temporaryDirectories: string[] = [];

async function getFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  const port = address.port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}

async function startServer() {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'lunch-hardening-'));
  temporaryDirectories.push(tempDir);
  const dataDir = path.join(tempDir, 'data');
  const port = await getFreePort();
  const child = spawn(processPath(), [
    path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(projectRoot, 'server.js'),
  ], {
    cwd: tempDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      LUNCH_DATA_DIR: dataDir,
      OMSK_ADMIN_CODE: 'test-omsk-code',
      GENERIC_ADMIN_CODE: 'test-generic-code',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  activeProcesses.push(child);
  let output = '';
  child.stdout?.on('data', chunk => { output += chunk.toString(); });
  child.stderr?.on('data', chunk => { output += chunk.toString(); });
  const baseUrl = `http://127.0.0.1:${port}`;

  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Server exited early: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/orders/2099-01-01?city=other`);
      if (response.ok) return { baseUrl, dataDir };
    } catch {
      // The child process needs a moment to initialize the database and listen.
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready: ${output}`);
}

function processPath(): string {
  return process.execPath;
}

async function stopProcesses() {
  await Promise.all(activeProcesses.splice(0).map(child => new Promise<void>(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    // tsx's inherited streams can outlive its exit while Windows releases SQLite handles.
    child.once('close', () => resolve());
    child.kill();
  })));
  for (const directory of temporaryDirectories.splice(0)) {
    const resolved = path.resolve(directory);
    if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(resolved).startsWith('lunch-hardening-')) {
      throw new Error(`Refusing to remove unexpected test directory: ${resolved}`);
    }
    rmSync(resolved, { recursive: true, force: true });
  }
}

afterEach(stopProcesses);

async function login(baseUrl: string, pathName: string, code: string): Promise<string> {
  const response = await fetch(`${baseUrl}${pathName}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0];
}

describe('admin route protection', () => {
  it('hides disabled cafes, blocks stale orders and allows restoring a cafe', async () => {
    const { baseUrl } = await startServer();
    const cookie = await login(baseUrl, '/api/omsk/admin/verify', 'test-omsk-code');
    const api = baseUrl + '/api/omsk';
    const list = async () => (await fetch(api + '/cafes')).json();
    const patch = (id: string, enabled: unknown, auth = cookie) => fetch(api + '/admin/cafes/' + id, {
      method: 'PATCH', headers: { Cookie: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    expect(await list()).toContainEqual({ id: 'festival', label: 'Фестиваль' });
    expect((await patch('festival', false, '')).status).toBe(401);
    const generic = await login(baseUrl, '/api/admin/verify', 'test-generic-code');
    expect((await patch('festival', false, generic)).status).toBe(401);
    expect((await fetch(api + '/admin/cafes')).status).toBe(401);
    expect((await patch('office', false)).status).toBe(404);
    expect((await patch('festival', 'false')).status).toBe(400);
    expect((await patch('festival', false)).status).toBe(200);
    expect(await list()).not.toContainEqual(expect.objectContaining({ id: 'festival' }));
    const admin = await fetch(api + '/admin/cafes', { headers: { Cookie: cookie } });
    expect(await admin.json()).toContainEqual({ id: 'festival', label: 'Фестиваль', enabled: false });
    const details = { employeeName: 'Test', department: 'QA', orderDate: '2099-01-03', address: 'festival' };
    const check = await fetch(api + '/can-order?' + new URLSearchParams(details));
    expect(await check.json()).toMatchObject({ canOrder: false, code: 'ADDRESS_DISABLED' });
    const post = (address: string) => fetch(api + '/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...details, address, items: [{ dishId: 'vegan_burger', category: 'vegan' }] }),
    });
    expect((await post('festival')).status).toBe(409);
    expect((await fetch(baseUrl + '/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...details, city: 'omsk', items: [{ dishId: 'vegan_burger' }] }),
    })).status).toBe(409);
    expect((await post('mega')).status).toBe(201);
    expect((await post('office_5')).status).toBe(201);
    expect((await patch('festival', true)).status).toBe(200);
    expect((await post('festival')).status).toBe(201);
  });

  it('checks menu prices on the server and reconciles Excel totals by address, department and day', async () => {
    const { baseUrl, dataDir } = await startServer();
    const cookie = await login(baseUrl, '/api/omsk/admin/verify', 'test-omsk-code');
    const db = new Database(path.join(dataDir, 'omsk.db'));
    try {
      db.exec(`INSERT INTO week_menu_items (id, name, category, price, weekNumber, isActive) VALUES
        ('hot', 'Горячее', 'hot', 250.10, 1, 1), ('salad', 'Салат', 'salad', 199.90, 1, 1),
        ('over', 'Дорогой салат', 'salad', 199.91, 1, 1), ('old', 'Старый салат', 'salad', 100, 1, 0)`);
    } finally { db.close(); }
    const first = '2099-02-01';
    const last = '2099-02-02';
    const hot = { dishId: 'hot', category: 'hot', price: 1, garnish: 'garnish_rice', sauce: 'sauce_tartar', garnishInSameBox: true };
    const salad = { dishId: 'salad', category: 'salad', price: 1 };
    const post = (address: string, orderDate: string, items: unknown[]) => fetch(`${baseUrl}/api/omsk/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeName: 'Проверка', department: 'Отдел', address, orderDate, items, totalPrice: 2 }),
    });
    const over = await post('office_5', first, [hot, { ...salad, dishId: 'over' }]);
    expect(over.status).toBe(400);
    expect(await over.text()).toContain('450');
    expect((await post('office_5', first, [{ ...salad, dishId: 'old' }])).status).toBe(400);
    expect((await post('office_5', first, [{ ...hot, category: 'pastry' }])).status).toBe(400);
    const saved = await post('office_5', first, [hot, salad]);
    expect(saved.status).toBe(201);
    expect(await saved.json()).toMatchObject({ totalPrice: 450, items: [{ price: 250.10 }, { price: 199.90 }] });
    expect((await post('office_14', first, [salad])).status).toBe(409);
    expect((await post('festival', first, [salad])).status).toBe(201);
    expect((await post('festival', last, [hot])).status).toBe(201);
    expect((await post('mega', last, [salad])).status).toBe(201);

    async function report(address: string) {
      const response = await fetch(`${baseUrl}/api/omsk/export/excel?startDate=${first}&endDate=${last}&address=${address}`,
        { headers: { Cookie: cookie } });
      expect(response.status).toBe(200);
      const book = XLSX.read(await response.arrayBuffer());
      const rows = (sheet: string) => XLSX.utils.sheet_to_json(book.Sheets[sheet], { header: 1 });
      return { summary: rows('Сводка'), day: rows('990201') };
    }
    // Disabling new orders must not remove historical amounts from any export.
    expect((await fetch(baseUrl + '/api/omsk/admin/cafes/festival', {
      method: 'PATCH', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    })).status).toBe(200);
    const all = await report('all');
    expect(all.summary).toEqual([
      ['Наименование', first, last, 'ИТОГО'],
      ['Фестиваль', 199.90, 250.10, 450], ['Мега', 0, 199.90, 199.90],
      ['Офис 5 этаж', 450, 0, 450], ['ИТОГО ПО ДНЯМ', 649.90, 450, 1099.90],
    ]);
    expect(all.day).toContainEqual(['', '', '', 'Итого:', 450]);
    expect(all.day).toContainEqual(['Салат', '', '', 2]);
    expect(all.day).toContainEqual(['Рис + Горячее', '', '', 1]);
    expect(all.day).toContainEqual(['', '', 'Тартар', 1]);
    expect((await report('coffee-shop')).summary).toContainEqual(['ИТОГО ПО ДНЯМ', 199.90, 450, 649.90]);
    expect((await report('office')).summary).toContainEqual(['ИТОГО ПО ДНЯМ', 450, 450]);
  });

  it('previews one supplier sheet and imports its sections atomically into the selected week and shared menus', async () => {
    const { baseUrl, dataDir } = await startServer();
    const cookie = await login(baseUrl, '/api/omsk/admin/verify', 'test-omsk-code');
    const db = new Database(path.join(dataDir, 'omsk.db'));
    try {
      db.exec(`INSERT INTO week_menu_items (id, name, category, weekNumber) VALUES
        ('old-hot', 'Прежнее горячее', 'hot', 3), ('keep-hot', 'Другая неделя', 'hot', 1);
        INSERT INTO other_items (id, name) VALUES ('old-extra', 'Прежняя закуска')`);
    } finally { db.close(); }
    const workbook = XLSX.utils.book_new();
    const header = ['Наименование', 'Состав', 'Граммовка', 'Цена', 'КБЖУ готового блюда'];
    const broth = ['Бульон овощной ВЕГАН', 'Морковь, укроп', 250, 210, '46 ккал (белки 1,4, жиры 0, углеводы 8,6)'];
    const rows = [header, ['Супы'], broth, ['Гарниры'], ['Рис ВЕГЕТАРИАН', 'Рис', 120, 0, '130 ккал (белки 2, жиры 0, углеводы 28)']];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Меню');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([...rows, ['Неизвестный раздел']]), 'Ошибка');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([header, ['Супы'], [...broth.slice(0, 3), 280, broth[4]]]), 'Новая цена');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const post = (action: string, sheet: string, adminCookie = cookie) => fetch(
      `${baseUrl}/api/omsk/import/supplier/${action}?${new URLSearchParams({ sheet, week: '3' })}`,
      { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: buffer },
    );
    const menu = (week: number) => fetch(`${baseUrl}/api/omsk/week-menu/${week}`).then(r => r.json());
    const original = await menu(3);
    const activeMenu = await menu(1);
    expect((await post('apply', 'Меню', '')).status).toBe(401);
    expect(await (await post('preview', 'Меню')).json()).toMatchObject({
      sheets: ['Меню', 'Ошибка', 'Новая цена'], errors: [], items: [
        { category: 'broth', name: 'Бульон овощной', isVegan: 1, price: 210, protein: 1.4, fats: 0 },
        { category: 'garnish', name: 'Рис', price: 0, isVegetarian: 1 },
      ],
    });
    expect((await post('apply', 'Ошибка')).status).toBe(422);
    expect(await menu(3)).toEqual(original);
    expect((await post('apply', 'Меню')).ok).toBe(true);
    const imported = await menu(3);
    expect(imported).toEqual([expect.objectContaining({ name: 'Бульон овощной', grams: 250, carbs: 8.6, calories: 46 })]);
    expect(await (await post('apply', 'Меню')).json()).toEqual({ added: 0, reused: 2, hidden: 0 });
    expect(await menu(3)).toEqual(imported);
    expect(await menu(1)).toEqual(activeMenu);
    const sides = await fetch(`${baseUrl}/api/omsk/garnishes`).then(r => r.json());
    expect(sides).toEqual([expect.objectContaining({ name: 'Рис', grams: 120, isVegetarian: 1, fats: 0 })]);
    for (const section of ['sauces', 'pastries', 'vegan-items', 'other-items']) {
      expect(await fetch(`${baseUrl}/api/omsk/${section}`).then(r => r.json())).toEqual([]);
    }

    const orderDate = '2099-01-03';
    expect((await fetch(`${baseUrl}/api/omsk/active-week`, {
      method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ weekNumber: 3 }),
    })).ok).toBe(true);
    const order = { employeeName: 'Тест истории', department: 'QA', orderDate, address: 'office', totalPrice: 210,
      items: [{ dishId: imported[0].id, dishName: imported[0].name, category: 'broth', price: 210 }] };
    expect((await fetch(`${baseUrl}/api/omsk/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order),
    })).status).toBe(201);
    // The single-menu UI sends just the sheet. Use the live menu, even when it isn't number 1.
    const replaceCurrent = (sheet: string) => fetch(
      `${baseUrl}/api/omsk/import/supplier/apply?${new URLSearchParams({ sheet })}`,
      { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: buffer },
    );
    expect(await (await replaceCurrent('Новая цена')).json()).toEqual({ added: 1, reused: 0, hidden: 2 });
    expect(await menu(1)).toEqual(activeMenu);
    expect(await menu(3)).toEqual([expect.objectContaining({ price: 280, id: expect.not.stringMatching(imported[0].id) })]);
    const archive = await fetch(`${baseUrl}/api/omsk/admin/week-menu/3`, { headers: { Cookie: cookie } }).then(r => r.json());
    expect(archive).toContainEqual(expect.objectContaining({ id: imported[0].id, price: 210, isActive: 0 }));
    expect(archive).toContainEqual(expect.objectContaining({ id: 'old-hot', isActive: 0 }));
    expect(await fetch(`${baseUrl}/api/omsk/orders/${orderDate}?address=all`).then(r => r.json())).toEqual([expect.objectContaining(order)]);
    const exported = await fetch(`${baseUrl}/api/omsk/export/excel?startDate=${orderDate}&endDate=${orderDate}`, { headers: { Cookie: cookie } });
    expect(exported.ok).toBe(true);
    const report = XLSX.read(await exported.arrayBuffer());
    const totals = XLSX.utils.sheet_to_json(report.Sheets[report.SheetNames[report.SheetNames.length - 1]], { header: 1 });
    expect(totals).toContainEqual(['ИТОГО ПО ДНЯМ', 210, 210]);
    const manual = await fetch(baseUrl + '/api/omsk/dishes', {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ручное блюдо', category: 'hot', price: 180 }),
    });
    expect(await manual.json()).toMatchObject({ weekNumber: 3, price: 180 });
    expect(await (await replaceCurrent('Меню')).json()).toEqual({ added: 0, reused: 2, hidden: 2 });
    expect(await menu(3)).toEqual(imported);
    expect(await menu(1)).toEqual(activeMenu);
  });

  it('allows the Omsk admin to delete legacy orders at any date or address without cancellation tokens', async () => {
    const { baseUrl, dataDir } = await startServer();
    const legacyOrders = [
      { id: 'legacy-past-office', employeeName: 'Test past employee', department: 'QA', orderDate: '2020-01-02', address: 'office_14' },
      { id: 'legacy-future-cafe', employeeName: 'Test future employee', department: 'QA', orderDate: '2099-01-03', address: 'festival' },
    ];
    const items = [{ dishId: 'fixture-soup', dishName: 'Тестовый суп', category: 'soup', price: 100 }];
    const database = new Database(path.join(dataDir, 'omsk.db'));
    try {
      const insertOrder = database.prepare(`
        INSERT INTO orders (id, employeeName, department, orderDate, items, address, city, timestamp, cancellationTokenHash)
        VALUES (?, ?, ?, ?, ?, ?, 'omsk', ?, NULL)
      `);
      for (const order of legacyOrders) {
        insertOrder.run(order.id, order.employeeName, order.department, order.orderDate, JSON.stringify(items), order.address, `${order.orderDate}T09:00:00.000Z`);
      }
    } finally {
      database.close();
    }

    const genericCookie = await login(baseUrl, '/api/admin/verify', 'test-generic-code');
    const omskCookie = await login(baseUrl, '/api/omsk/admin/verify', 'test-omsk-code');
    for (const order of legacyOrders) {
      const deleteUrl = `${baseUrl}/api/omsk/orders/${order.id}`;
      const listUrl = `${baseUrl}/api/omsk/orders/${order.orderDate}?address=${order.address}`;
      expect((await fetch(deleteUrl, { method: 'DELETE' })).status).toBe(401);
      expect((await fetch(deleteUrl, { method: 'DELETE', headers: { Cookie: genericCookie } })).status).toBe(401);
      expect(await fetch(listUrl).then(response => response.json())).toEqual([
        expect.objectContaining({ id: order.id }),
      ]);

      expect((await fetch(deleteUrl, { method: 'DELETE', headers: { Cookie: omskCookie } })).status).toBe(204);
      expect(await fetch(listUrl).then(response => response.json())).toEqual([]);
    }

    const logsResponse = await fetch(`${baseUrl}/api/omsk/order-logs`, { headers: { Cookie: omskCookie } });
    expect(logsResponse.status).toBe(200);
    const logs = await logsResponse.json() as Array<{ orderId: string; action: string; employeeName: string; department: string; details: string }>;
    expect(logs).toHaveLength(2);
    for (const order of legacyOrders) {
      const log = logs.find(entry => entry.orderId === order.id);
      expect(log).toMatchObject({ action: 'deleted', employeeName: order.employeeName, department: 'QA' });
      expect(JSON.parse(log!.details)).toEqual(items);
    }
  });

  it('filters SPB orders by cafe even if an address file contains mixed entries', async () => {
    const { baseUrl, dataDir } = await startServer();
    const orderDate = '2025-10-08';
    const storedOrders = [
      { id: 'kirova-order', employeeName: 'Test Kirova', department: 'QA', orderDate, address: 'kirova', items: [], timestamp: orderDate },
      { id: 'vokzal-order', employeeName: 'Test Vokzal', department: 'QA', orderDate, address: 'vokzal', items: [], timestamp: orderDate },
      { id: 'later-kirova-order', employeeName: 'Test Later', department: 'QA', orderDate: '2025-10-09', address: 'kirova', items: [], timestamp: orderDate },
      { id: 'legacy-kirova-order', employeeName: 'Test Legacy', department: 'QA', orderDate, items: [], timestamp: orderDate },
    ];
    writeFileSync(path.join(dataDir, 'orders_spb_kirova.json'), JSON.stringify(storedOrders));

    const response = await fetch(`${baseUrl}/api/spb/orders/${orderDate}?address=kirova&city=spb`);
    expect(response.status).toBe(200);
    const orders = await response.json() as Array<{ id: string; address: string }>;
    expect(orders.map(order => order.id)).toEqual(['kirova-order', 'legacy-kirova-order']);
    expect(orders[1].address).toBe('kirova');
  }, 15_000);

  it('rejects unauthed writes and exports, isolates scopes, and preserves public ordering/cancellation', async () => {
    const { baseUrl, dataDir } = await startServer();
    const beforeSpb = readFileSync(path.join(dataDir, 'menu_spb.json'), 'utf8');
    const blockedRange = JSON.stringify({ startDate: '2099-01-01', endDate: '2099-01-02', message: 'blocked' });
    const denied = [
      await fetch(`${baseUrl}/api/menu/items?city=other`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '[]' }),
      await fetch(`${baseUrl}/api/menu/config?city=other`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categories: [] }) }),
      await fetch(`${baseUrl}/api/disabled-dates?city=other`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: blockedRange }),
      await fetch(`${baseUrl}/api/spb/periods`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count: 1 }) }),
      await fetch(`${baseUrl}/api/spb/periods/rebuild`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ months: 1 }) }),
      await fetch(`${baseUrl}/api/spb/menu/period-test`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [] }) }),
      await fetch(`${baseUrl}/api/spb/disabled-dates`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: blockedRange }),
      await fetch(`${baseUrl}/api/spb/export/excel?startDate=2026-01-01&endDate=2026-01-02&address=office`),
      await fetch(`${baseUrl}/api/omsk/orders-range?startDate=2026-01-01&endDate=2026-01-02`),
      await fetch(`${baseUrl}/api/omsk/disabled-dates`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: blockedRange }),
      await fetch(`${baseUrl}/api/omsk/settings/sensitive`),
    ];
    expect(denied.map(response => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 401, 401, 401]);
    expect(readFileSync(path.join(dataDir, 'menu_spb.json'), 'utf8')).toBe(beforeSpb);

    const invalidPublicOrder = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(invalidPublicOrder.status).toBe(400);

    const omskCookie = await login(baseUrl, '/api/omsk/admin/verify', 'test-omsk-code');
    const genericCookie = await login(baseUrl, '/api/admin/verify', 'test-generic-code');
    expect((await fetch(`${baseUrl}/api/omsk/orders-range?startDate=2026-01-01&endDate=2026-01-02`, { headers: { Cookie: omskCookie } })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/menu/items?city=other`, {
      method: 'PUT', headers: { Cookie: genericCookie, 'Content-Type': 'application/json' }, body: '[]',
    })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/spb/disabled-dates`, {
      method: 'PUT', headers: { Cookie: omskCookie, 'Content-Type': 'application/json' }, body: blockedRange,
    })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/spb/disabled-dates`, {
      method: 'PUT', headers: { Cookie: genericCookie, 'Content-Type': 'application/json' }, body: blockedRange,
    })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/spb/periods`, {
      method: 'POST', headers: { Cookie: genericCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ count: 1 }),
    })).status).toBe(200);

    const newOrder = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeName: 'Test Employee', department: 'QA', orderDate: '2099-01-02', items: [], address: 'office_10', city: 'other' }),
    });
    expect(newOrder.status).toBe(201);
    const created = await newOrder.json() as { id: string; cancellationToken: string; cancelTokenHash?: string };
    expect(created.cancellationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(created.cancelTokenHash).toBeUndefined();
    const list = await fetch(`${baseUrl}/api/orders/2099-01-02?city=other&address=office_10`).then(response => response.json()) as Array<Record<string, unknown>>;
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty('cancellationToken');
    expect(list[0]).not.toHaveProperty('cancellationTokenHash');
    expect(list[0]).not.toHaveProperty('cancelTokenHash');
    const storedBeforeDelete = readFileSync(path.join(dataDir, 'orders_other_office_10.json'), 'utf8');
    expect(storedBeforeDelete).not.toContain(created.cancellationToken);
    expect(storedBeforeDelete).toContain('cancellationTokenHash');

    const deniedDelete = await fetch(`${baseUrl}/api/orders/${created.id}?city=other&address=office_10`, { method: 'DELETE' });
    expect(deniedDelete.status).toBe(401);
    const wrongTokenDelete = await fetch(`${baseUrl}/api/orders/${created.id}?city=other&address=office_10`, {
      method: 'DELETE', headers: { 'x-order-cancellation-token': `${created.cancellationToken.slice(0, -1)}${created.cancellationToken.endsWith('0') ? '1' : '0'}` },
    });
    expect(wrongTokenDelete.status).toBe(401);
    const validDelete = await fetch(`${baseUrl}/api/orders/${created.id}?city=other&address=office_10`, {
      method: 'DELETE', headers: { 'x-order-cancellation-token': created.cancellationToken },
    });
    expect(validDelete.status).toBe(204);
    const stored = readFileSync(path.join(dataDir, 'orders_other_office_10.json'), 'utf8');
    expect(stored).toBe('[]');

    const omskOrder = await fetch(`${baseUrl}/api/omsk/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeName: 'Omsk test', department: 'QA', orderDate: '2099-01-03',
        items: [{ dishId: 'vegan_burger', category: 'vegan' }], address: 'office' }),
    });
    expect(omskOrder.status).toBe(201);
    const omskCreated = await omskOrder.json() as { id: string; cancellationToken: string };
    const omskList = await fetch(`${baseUrl}/api/omsk/orders/2099-01-03?address=office`).then(response => response.json()) as Array<Record<string, unknown>>;
    expect(omskList).toHaveLength(1);
    expect(omskList[0]).not.toHaveProperty('cancellationTokenHash');
    expect((await fetch(`${baseUrl}/api/omsk/orders/${omskCreated.id}?address=office`, { method: 'DELETE' })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/omsk/orders/${omskCreated.id}?address=office`, {
      method: 'DELETE', headers: { 'x-order-cancellation-token': omskCreated.cancellationToken },
    })).status).toBe(204);
  });
});
