// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { ThemeProvider } from '../theme/ThemeContext';
import OmskApp from './OmskApp';
import ThemeSelector from './ThemeSelector';

vi.mock('./OmskOrderForm', () => ({ default: () => null }));

it('keeps the latest café orders below the form when a previous response arrives late', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('selectedDepartment', JSON.stringify('Бухгалтерия'));
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let firstRequest: AbortSignal | undefined;
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const url = new URL(path, location.origin);
    if (url.pathname === '/api/omsk/cafes') {
      return Response.json([{ id: 'mega', label: 'Мега' }, { id: 'festival', label: 'Фестиваль' }]);
    }
    if (!url.pathname.startsWith('/api/omsk/orders/')) return Response.json([]);
    const address = url.searchParams.get('address');
    if (address === 'mega') {
      firstRequest = init?.signal ?? undefined;
      await delayed;
    }
    return Response.json([{
      id: address, address, orderDate: url.pathname.split('/').pop(),
      employeeName: address === 'festival' ? 'Анна' : 'Иван',
      department: address === 'office' ? 'Бухгалтерия' : address,
      items: [
        { dishId: 'soup', dishName: 'Борщ', composition: 'Свёкла, капуста' },
        { dishId: 'hot', dishName: 'Котлета', composition: 'Говядина, лук',
          garnishName: 'Пюре', garnishComposition: 'Картофель, молоко', sauceName: 'Соус', sauceComposition: 'Томаты' },
      ],
    }]);
  });

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  async function select(label: string, name: string) {
    await act(async () => container.querySelector<HTMLButtonElement>(`button[aria-label^="${label},"]`)!.click());
    const option = [...container.querySelectorAll<HTMLElement>('[role=option]')].find(o => o.textContent === name);
    await act(async () => option!.click());
  }
  try {
    await act(async () => root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ThemeProvider omsk><OmskApp /></ThemeProvider>
      </MemoryRouter>
    ));
    const results = container.querySelector('.order-new + #orders .order-results')!;
    expect(results.textContent).toContain('Иван');
    const orderDate = container.querySelector<HTMLInputElement>('#orders input[type=date]')!.value;
    expect(results.querySelector('time')?.dateTime).toBe(orderDate);
    expect(results.querySelector('time')?.textContent).toBe(orderDate.split('-').reverse().join('.'));
    await select('Фильтр по отделу', 'Бухгалтерия');
    await select('Кофейня', 'Мега');
    expect(results.textContent).not.toContain('Иван');
    await select('Кофейня', 'Фестиваль');
    expect(firstRequest?.aborted).toBe(true);
    expect(results.textContent).toContain('Анна');
    expect(results.textContent).toContain('Состав: Свёкла, капуста');
    expect(results.textContent).toContain('Состав: Говядина, лук');
    expect(results.textContent).toContain('Состав гарнира: Картофель, молоко');
    expect(results.textContent).toContain('Состав соуса: Томаты');
    await act(async () => release());
    expect(results.textContent).toContain('Анна');
    expect(results.textContent).not.toContain('Иван');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});

it('remembers André for Omsk without changing the shared theme', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('omsk_theme_id', 'march7th');
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = (omsk: boolean, key: string) => act(async () => root.render(
    <ThemeProvider key={key} omsk={omsk}><ThemeSelector /></ThemeProvider>
  ));
  const open = () => act(async () => container.querySelector('button')!.click());
  try {
    await render(true, 'omsk');
    await open();
    const andre = [...container.querySelectorAll('button')].find(button => button.textContent === 'André')!;
    await act(async () => andre.click());
    expect(localStorage.getItem('lunch_theme_omsk')).toBe('andre');
    expect(localStorage.getItem('omsk_theme_id')).toBe('march7th');
    await render(true, 'revisit');
    expect(container.textContent).toBe('André');
    const style = document.documentElement.style;
    expect(style.getPropertyValue('--color-primary')).toBe('#702D43');
    expect(style.getPropertyValue('--color-secondary')).toBe('#A9ADB5');
    await render(false, 'samara');
    expect(container.textContent).toBe('March 7th');
    await open();
    expect(container.textContent).not.toContain('André');
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
