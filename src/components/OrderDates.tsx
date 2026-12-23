import { useRef, useState, type PointerEvent } from 'react';
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { getOrderDateBlockInfo } from '../utils/orderDateBlock';
import './OrderDates.css';

interface Props {
  dates: string[];
  onChange: (dates: string[]) => void;
  disabledDates: unknown;
  disabled: boolean;
}

const monthTitle = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });

function iso(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function day(date: string) {
  return new Date(date + 'T12:00:00');
}

function summary(dates: string[]) {
  if (!dates.length) return 'Выберите даты';
  const ranges: string[] = [];
  for (let i = 0; i < dates.length; i++) {
    const start = day(dates[i]);
    const next = day(dates[i]);
    while (i + 1 < dates.length) {
      next.setDate(next.getDate() + 1);
      if (iso(next) !== dates[i + 1]) break;
      i++;
    }
    const end = day(dates[i]);
    const format = start.getFullYear() === new Date().getFullYear() && end.getFullYear() === start.getFullYear()
      ? shortDate : fullDate;
    const first = start.getMonth() === end.getMonth() ? start.getDate() : format.format(start);
    ranges.push(start.getTime() === end.getTime() ? format.format(start) : `${first}–${format.format(end)}`);
  }
  return ranges.join(', ');
}

type Drag = { pointer: number; start: string; end: string };

export default function OrderDates({ dates, onChange, disabledDates, disabled }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(() => new Date());
  const [drag, setDrag] = useState<Drag | null>(null);
  const today = iso(new Date());
  const year = month.getFullYear();
  const index = month.getMonth();
  const offset = (new Date(year, index, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const date = new Date(year, index, 1 - offset + i);
    const key = iso(date);
    return { date, key, ...getOrderDateBlockInfo(key, disabledDates) };
  });

  // Commit only on release so moving a pointer never starts order checks.
  function selection({ start, end }: Pick<Drag, 'start' | 'end'>) {
    const next = new Set(dates);
    const [first, last] = start < end ? [start, end] : [end, start];
    if (start === end && next.has(start)) next.delete(start);
    else for (const cell of cells) {
      if (!cell.blocked && cell.key >= first && cell.key <= last) next.add(cell.key);
    }
    return [...next].sort();
  }

  function point(event: PointerEvent<HTMLButtonElement>) {
    const target = document.elementFromPoint(event.clientX, event.clientY);
    return target instanceof HTMLElement ? target.dataset.date : undefined;
  }

  function navigate(delta: number) {
    setDrag(null);
    setMonth(new Date(year, index + delta, 1));
  }

  const initialFocus = cells.find(c => !c.blocked && dates.includes(c.key) && c.date.getMonth() === index) ??
    cells.find(c => !c.blocked && c.key === today) ??
    cells.find(c => !c.blocked && c.date.getMonth() === index);
  const preview = drag ? selection(drag) : dates;
  return (
    <div className="order-dates">
      <label htmlFor="order-date">Даты заказа</label>
      <button id="order-date" type="button" className="os-trigger" aria-haspopup="dialog" disabled={disabled}
        onClick={() => {
          setMonth(day(dates[0] || today));
          dialog.current?.showModal();
        }}>
        <span>{summary(dates)}</span><CalendarDaysIcon aria-hidden="true" />
      </button>
      <dialog ref={dialog} className="dates-popup" aria-label="Даты заказа" onClose={() => setDrag(null)}
        onClick={event => {
          if (event.target === dialog.current) dialog.current.close();
        }}>
        <div className="dates-body">
          <div className="dates-heading">
            <button type="button" aria-label="Предыдущий месяц" onClick={() => navigate(-1)}><ChevronLeftIcon /></button>
            <strong aria-live="polite">{monthTitle.format(month)}</strong>
            <button type="button" aria-label="Следующий месяц" onClick={() => navigate(1)}><ChevronRightIcon /></button>
          </div>
          <p>Нажмите на день или проведите по датам, чтобы выбрать несколько подряд.</p>
          <div className="dates-week" aria-hidden="true">
            {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d => <span key={d}>{d}</span>)}
          </div>
          <div className="dates-grid" onContextMenu={event => event.preventDefault()}>
            {cells.map(({ date, key, blocked, message }, i) => (
              <button type="button" key={key} data-date={key} data-outside={date.getMonth() !== index}
                aria-current={key === today ? 'date' : undefined}
                aria-label={fullDate.format(date)} aria-pressed={preview.includes(key)}
                disabled={blocked} title={blocked ? message || 'Приём заказов закрыт' : undefined}
                tabIndex={key === initialFocus?.key ? 0 : -1}
                onKeyDown={event => {
                  const delta: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -7, ArrowDown: 7 };
                  const step = delta[event.key];
                  if (!step) return;
                  event.preventDefault();
                  let target = i + step;
                  while (cells[target]?.blocked) target += step;
                  const button = event.currentTarget.parentElement?.children[target] as HTMLButtonElement | undefined;
                  button?.focus();
                }}
                onPointerDown={event => {
                  if (!event.isPrimary || event.button !== 0 || blocked) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDrag({ pointer: event.pointerId, start: key, end: key });
                }}
                onPointerMove={event => {
                  if (drag?.pointer !== event.pointerId) return;
                  const end = point(event);
                  if (end && end !== drag.end) setDrag({ ...drag, end });
                }}
                onPointerUp={event => {
                  if (drag?.pointer !== event.pointerId) return;
                  onChange(selection({ ...drag, end: point(event) || drag.end }));
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onLostPointerCapture={() => setDrag(null)}
                onClick={event => {
                  if (event.detail === 0) onChange(selection({ start: key, end: key }));
                }}>
                {date.getDate()}
              </button>
            ))}
          </div>
          <div className="dates-actions">
            <button type="button" onClick={() => onChange([])} disabled={!dates.length}>Очистить</button>
            <button type="button" onClick={() => setMonth(new Date())}>Сегодня</button>
            <button type="button" onClick={() => dialog.current?.close()}>Готово{preview.length ? ' · ' + preview.length : ''}</button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
