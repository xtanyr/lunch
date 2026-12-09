// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ThemeProvider } from '../theme/ThemeContext';
import OmskOrderForm from './OmskOrderForm';

it('shows the selected dishes without prices and still enforces the order limit', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', async (url: string) => {
    const data = url.endsWith('/active-week') ? { weekNumber: 1 } : url.endsWith('/week-menu/1') ? [
      { id: 'soup', name: 'Борщ', category: 'soup', price: 210 },
      { id: 'hot', name: 'Жаркое', category: 'hot', price: 250 },
    ] : [];
    return { ok: true, json: async () => data };
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <ThemeProvider>
        <OmskOrderForm currentOrder={{ employeeName: '', department: '', items: [] }}
          setCurrentOrder={vi.fn()} onSubmit={vi.fn()} isSubmitting={false} selectedAddress="mega" />
      </ThemeProvider>
    ));
    const button = (name: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.includes(name))!;
    expect(container.textContent).not.toMatch(/Итого:|₽/);
    expect(button('Жаркое').disabled).toBe(false);
    await act(async () => button('Борщ').click());
    expect(container.textContent).toContain('Ваш заказ:');
    expect(container.textContent).toContain('Суп: Борщ');
    expect(container.textContent).not.toMatch(/Итого:|₽|210 из 450/);
    expect(button('Жаркое').disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
