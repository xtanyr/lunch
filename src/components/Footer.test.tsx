// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import Footer from './Footer';

it('keeps the picture across renders and restarts the two-minute timer after a manual shuffle', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const picture = () => container.querySelector('img')!.getAttribute('src');
  const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  try {
    await act(async () => root.render(<Footer />));
    const first = picture();
    await advance(60_000);
    await act(async () => root.render(<Footer />));
    await advance(59_999);
    expect(picture()).toBe(first);
    await advance(1);
    const second = picture();
    expect(second).not.toBe(first);
    await advance(30_000);
    await act(async () => container.querySelector('button')!.click());
    const third = picture();
    expect(third).not.toBe(second);
    await advance(119_999);
    expect(picture()).toBe(third);
    await advance(1);
    expect(picture()).not.toBe(third);
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
