import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CheckIcon, ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';

type Choice = { id: string; label: string };
type Props = {
  label: string;
  placeholder: string;
  options: Choice[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  searchable?: boolean;
};

export default function OrderSelect({ label, placeholder, options, value, onChange, disabled, searchable }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const selected = options.find(o => o.id === value);
  const visible = options.filter(o => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const active = Math.min(cursor, visible.length - 1);

  useEffect(() => {
    if (!open) return;
    if (!searchable) list.current?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, searchable]);

  useEffect(() => {
    if (!open || disabled) return;
    const option = list.current?.children[active] as HTMLElement | undefined;
    if (option && list.current) {
      const box = list.current;
      if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
      if (option.offsetTop + option.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight;
      }
    }
  }, [open, active, query, disabled]);

  function show() {
    setQuery('');
    setCursor(Math.max(0, options.findIndex(item => item.id === value)));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(item: Choice) {
    onChange(item.id);
    close();
  }

  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter' || (!searchable && e.key === ' ')) {
      e.preventDefault();
      if (visible[active]) choose(visible[active]);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor(Math.max(0, Math.min(visible.length - 1, active + (e.key === 'ArrowUp' ? -1 : 1))));
    } else if (!searchable && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      setCursor(e.key === 'Home' ? 0 : visible.length - 1);
    }
  }

  const expanded = open && !disabled;
  const highlighted = active < 0 ? undefined : id + '-' + active;
  return (
    <div className="order-select" ref={root} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" className="os-trigger" ref={trigger} disabled={disabled}
        aria-label={label + ', ' + (selected?.label || placeholder)}
        aria-haspopup="listbox" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
        onClick={() => expanded ? close() : show()}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(); }
        }}>
        <span>{selected?.label || placeholder}</span><ChevronDownIcon aria-hidden="true" />
      </button>
      {expanded && <div className="os-popover" onKeyDown={keys}>
        {searchable && <div className="os-search">
          <MagnifyingGlassIcon aria-hidden="true" />
          <input type="search" autoFocus role="combobox" aria-label={'Поиск · ' + label}
            placeholder="Найти…" value={query} aria-expanded="true" aria-controls={id}
            aria-autocomplete="list" aria-activedescendant={highlighted}
            onChange={event => { setQuery(event.target.value); setCursor(0); }} />
        </div>}
        <div className="os-list" ref={list} id={id} role="listbox" aria-label={label}
          tabIndex={searchable ? undefined : -1} aria-activedescendant={searchable ? undefined : highlighted}
          >
          {visible.map((item, index) => (
            <div key={item.id} id={id + '-' + index} role="option" aria-selected={value === item.id}
              data-active={index === active} onMouseDown={e => e.preventDefault()} onClick={() => choose(item)}>
              {item.label}{item.id === value && <CheckIcon aria-hidden="true" />}
            </div>
          ))}
        </div>
        {!visible.length && <p role="status">Ничего не найдено</p>}
      </div>}
    </div>
  );
}
