// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import OrderDates from './OrderDates';

it('previews a backwards drag across weeks, skips blocked dates and preserves other selections', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const change = vi.fn();
  const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('[data-date]')];
  const date = (i: number) => buttons()[i].dataset.date!;
  const render = (dates: string[], blocked: string) => act(async () => root.render(
    <OrderDates dates={dates} onChange={change} disabled={false}
      disabledDates={[{ startDate: blocked, endDate: blocked }]} />
  ));
  try {
    await render([], '');
    await render([date(4), date(15)], date(14));
    const start = buttons()[17];
    start.setPointerCapture = vi.fn();
    document.elementFromPoint = () => buttons()[12];
    const send = async (type: string) => act(async () => {
      start.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { isPrimary: true, pointerId: 1 }));
    });
    await send('pointerdown');
    await send('pointermove');
    expect(change).not.toHaveBeenCalled();
    expect(buttons()[14].disabled).toBe(true);
    expect(buttons()[14].getAttribute('aria-pressed')).toBe('false');
    expect(buttons()[13].getAttribute('aria-pressed')).toBe('true');
    await send('pointercancel');
    expect(buttons()[13].getAttribute('aria-pressed')).toBe('false');
    await send('pointerdown');
    await send('pointerup');
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith([4, 12, 13, 15, 16, 17].map(date));
    await act(async () => buttons()[15].click());
    expect(change).toHaveBeenLastCalledWith([date(4)]);
  } finally {
    await act(async () => root.unmount());
    Reflect.deleteProperty(document, 'elementFromPoint');
    vi.unstubAllGlobals();
  }
});
