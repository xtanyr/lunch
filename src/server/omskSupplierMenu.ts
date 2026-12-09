import XLSX from 'xlsx';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

const sections = {
  'салаты': 'salad', 'вторые блюда': 'hot', 'супы': 'soup', 'бульоны': 'broth',
  'гарниры': 'garnish', 'соусы': 'sauce', 'выпечка': 'pastry', 'дополнительные блюда': 'vegan',
} as const;

type Category = typeof sections[keyof typeof sections];
const sectionByName = new Map<string, Category>(Object.entries(sections));
const sharedTables: Partial<Record<Category, string>> = {
  garnish: 'garnishes', sauce: 'sauces', pastry: 'pastries', vegan: 'vegan_items',
};

const clean = (value: unknown) => String(value ?? '').replace(/\s+/gu, ' ').trim();
const key = (value: unknown) => clean(value).toLowerCase();
const dietTag = /\s+\(?(ВЕГАН|ВЕГЕТАРИАН(?:СКОЕ|СКИЙ|СКАЯ)?)\)?$/iu;

function quantity(value: unknown, unit: RegExp) {
  const raw = clean(value).replace(unit, '').trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return NaN;
  return Number(raw.replace(',', '.'));
}

function nutrition(value: unknown) {
  const content = clean(value).toLowerCase();
  const number = '(\\d+(?:[.,]\\d+)?)';
  const nutrient = (label: string) => {
    const match = content.match(new RegExp(label + '\\s*[:=]?\\s*' + number))
      ?? content.match(new RegExp(number + '\\s*г?\\s*' + label));
    return match ? Number(match[1].replace(',', '.')) : null;
  };
  const energy = content.match(new RegExp(number + '\\s*ккал'));
  return {
    calories: energy ? Number(energy[1].replace(',', '.')) : null,
    protein: nutrient('белки'), fats: nutrient('жиры'), carbs: nutrient('углеводы'),
  };
}

export interface SupplierDish {
  category: Category;
  name: string;
  composition: string;
  grams: number;
  price: number;
  calories: number | null;
  protein: number | null;
  fats: number | null;
  carbs: number | null;
  isVegan: number;
  isVegetarian: number;
}

export function readSupplierMenu(buffer: Buffer, selected?: string) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) throw Error('Ожидается книга Excel (.xlsx).');
  const sheets = XLSX.read(buffer, { bookSheets: true }).SheetNames;
  const sheet = selected ?? sheets[0];
  if (!sheets.includes(sheet)) throw Error('Лист отсутствует в книге.');
  const result = { sheets, sheet, items: [] as SupplierDish[], errors: [] as string[] };
  const ws = XLSX.read(buffer, { sheets: [sheets.indexOf(sheet)] }).Sheets[sheet];
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  if (range.e.r >= 10000 || range.e.c >= 256) throw Error('Слишком большой диапазон на листе меню.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, range: 0 });
  const headerIndex = rows.findIndex(r => r.some(c => key(c) === 'состав') && r.some(c => key(c) === 'цена'));
  const headers = (rows[headerIndex] ?? []).map(key);
  const [composition, grams, price, facts] = [headers.indexOf('состав'), headers.indexOf('граммовка'),
    headers.indexOf('цена'), headers.findIndex(h => h?.startsWith('кбжу'))];
  let name = headers.indexOf('наименование');
  if (name < 0 && composition === 1 && !headers[0]) name = 0;
  if ([name, composition, grams, price, facts].some(i => i < 0)) {
    result.errors.push('Выберите лист с колонками «Наименование», «Состав», «Граммовка», «Цена» и «КБЖУ».');
    return result;
  }
  let section: Category | undefined;
  const seen = new Set<string>();
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r.some(v => clean(v))) continue;
    const title = clean(r[name]);
    const issue = (msg: string) => result.errors.push(`Строка ${i + 1}: ${msg}`);
    if (title && [composition, grams, price, facts].every(j => !clean(r[j]))) {
      section = sectionByName.get(key(title));
      if (!section) issue(`неизвестный раздел «${title}».`);
      continue;
    }
    if (!section || !title) { issue('отсутствует раздел или название блюда.'); continue; }
    const tag = title.match(dietTag)?.[1].toUpperCase();
    const dishName = title.replace(dietTag, '');
    const category = section === 'soup' && /^бульон(?:\s|$)/iu.test(dishName) ? 'broth' : section;
    const nutrients = nutrition(r[facts]);
    const item = {
      category, name: dishName, composition: clean(r[composition]), grams: quantity(r[grams], /\s*(?:гр?\.?)$/iu),
      price: quantity(r[price], /\s*(?:₽|руб\.?)$/iu), ...nutrients,
      isVegan: Number(tag === 'ВЕГАН'), isVegetarian: Number(!!tag?.startsWith('ВЕГЕТАРИАН')),
    };
    const kopecks = Math.round(item.price * 100);
    if (!Number.isSafeInteger(kopecks) || kopecks / 100 !== item.price) {
      issue('укажите цену в рублях с точностью до копейки.'); continue;
    }
    if (!Number.isFinite(item.grams) || item.grams <= 0) {
      issue('проверьте граммовку.'); continue;
    }
    if (['garnish', 'sauce', 'pastry'].includes(category) ? item.price !== 0 : item.price === 0) {
      issue('нулевая цена предусмотрена для гарниров, соусов и выпечки.'); continue;
    }
    if (clean(r[facts]) && Object.values(nutrients).includes(null)) {
      issue('не удалось разобрать КБЖУ.'); continue;
    }
    const identity = category + ':' + key(dishName);
    if (seen.has(identity)) { issue(`повтор блюда «${dishName}» в одном разделе.`); continue; }
    seen.add(identity);
    result.items.push(item);
  }
  if (!result.items.length && !result.errors.length) result.errors.push('На листе нет блюд.');
  return result;
}

export function saveSupplierMenu(db: Database.Database, week: number, items: SupplierDish[]) {
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM weeks WHERE weekNumber = ?').get(week)) throw Error('Неделя отсутствует.');
    if (!items.length) throw Error('На листе нет блюд.');
    let added = 0;
    let reused = 0;
    let hidden = 0;
    const keepByTable = new Map<string, string[]>();
    for (const category of new Set(items.map(item => item.category))) {
      const shared = sharedTables[category];
      const table = shared ?? 'week_menu_items';
      const keep = keepByTable.get(table) ?? [];
      keepByTable.set(table, keep);
      const fields = ['name', 'composition', 'grams', 'calories', 'protein', 'fats', 'carbs', 'isVegan', 'isVegetarian'];
      if (!shared || category === 'vegan') fields.push('price');
      if (!shared) fields.push('weekNumber', 'category');
      // Reuse only an identical version. Older orders may reference a namesake at a different price.
      const find = db.prepare(`SELECT id, isActive FROM ${table} WHERE ${fields.map(c => c + ' IS @' + c).join(' AND ')}
        ORDER BY isActive DESC, id LIMIT 1`);
      const columns = ['id', ...fields];
      const insert = db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(c => '@' + c).join(', ')})`);
      const activate = db.prepare(`UPDATE ${table} SET isActive = 1 WHERE id = ?`);
      for (const dish of items.filter(item => item.category === category)) {
        const values = { ...dish, weekNumber: week };
        const match = find.get(values) as { id: string; isActive: number } | undefined;
        if (match) {
          if (!match.isActive) activate.run(match.id);
          keep.push(match.id);
          reused++;
        } else {
          const id = randomUUID();
          insert.run({ ...values, id });
          keep.push(id);
          added++;
        }
      }
    }
    // Include empty sections and the legacy shared "other" section in the replacement.
    for (const table of ['week_menu_items', ...Object.values(sharedTables), 'other_items']) {
      const scope = table === 'week_menu_items' ? ' AND weekNumber = @week' : '';
      hidden += db.prepare(`UPDATE ${table} SET isActive = 0 WHERE isActive = 1${scope}
        AND id NOT IN (SELECT value FROM json_each(@keep))`).run({
        week, keep: JSON.stringify(keepByTable.get(table) ?? []),
      }).changes;
    }
    return { added, reused, hidden };
  }).immediate();
}
