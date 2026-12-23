import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';

interface Cafe {
  id: string;
  label: string;
  enabled: boolean;
}

const byName = (a: Cafe, b: Cafe) => a.label.localeCompare(b.label, 'ru');
const filters = ['Все', 'Доступны', 'Скрыты'] as const;

export default function OmskCafes() {
  const [cafes, setCafes] = useState<Cafe[] | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [createError, setCreateError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<typeof filters[number]>('Все');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch('/api/omsk/admin/cafes', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const list: Cafe[] = await response.json();
        if (!controller.signal.aborted) setCafes(list.sort(byName));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить кофейни.');
      });
    return () => controller.abort();
  }, [retry]);

  function closeForm() {
    setAdding(false);
    setName('');
    setCreateError('');
    addButton.current?.focus();
  }

  async function createCafe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    setPending('create');
    setCreateError('');
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/omsk/admin/cafes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: name.trim() }),
      });
      if (response.status === 401) {
        setCreateError('Сессия истекла. Войдите в админку снова.');
        return;
      }
      if (response.status === 400 || response.status === 409) {
        setCreateError((await response.json()).error);
        return;
      }
      if (!response.ok) throw Error();
      const saved: Cafe = await response.json();
      setCafes(list => [...(list ?? []), saved].sort(byName));
      setQuery('');
      setFilter('Все');
      setNotice('Кофейня «' + saved.label + '» добавлена и доступна для заказов.');
      closeForm();
    } catch {
      setCreateError('Не удалось добавить кофейню. Проверьте соединение и повторите попытку.');
    } finally {
      setPending('');
    }
  }

  async function toggle(cafe: Cafe) {
    setPending(cafe.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/omsk/admin/cafes/' + encodeURIComponent(cafe.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !cafe.enabled }),
      });
      if (!response.ok) throw Error();
      const saved: Cafe = await response.json();
      setCafes(list => list && list.map(row => row.id === saved.id ? saved : row));
      setNotice('«' + saved.label + '» ' + (saved.enabled ? 'снова доступна для заказов.' : 'скрыта из списка заказов.'));
    } catch {
      setError('Не удалось сохранить изменения. Обновите список и повторите попытку.');
    } finally {
      setPending('');
    }
  }

  const enabled = cafes?.filter(cafe => cafe.enabled).length ?? 0;
  const counts = [cafes?.length, enabled, (cafes?.length ?? 0) - enabled];
  const visible = cafes?.filter(cafe =>
    (filter === 'Все' || cafe.enabled === (filter === 'Доступны')) &&
    cafe.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <section>
      <div className="oa-cafe-heading">
        <h2>Кофейни</h2>
        {cafes && <button type="button" ref={addButton} className="oa-add-cafe"
          aria-expanded={adding} aria-controls={adding ? 'oa-create-cafe' : undefined}
          onClick={() => {
            if (pending) return;
            if (adding) closeForm();
            else { setAdding(true); setNotice(''); }
          }}>
          <PlusIcon aria-hidden="true" />Добавить кофейню
        </button>}
      </div>
      <p className="oa-sub">Скрытые кофейни нельзя выбрать для нового заказа. Уже оформленные заказы останутся в истории и отчётах.</p>
      {error && <p role="alert">{error} <button className="underline" onClick={() => setRetry(n => n + 1)}>Обновить список</button></p>}
      {!cafes && !error && <p>Загрузка кофеен…</p>}
      {cafes && <>
        {adding && <form id="oa-create-cafe" className="oa-create-cafe" onSubmit={createCafe}
          onKeyDown={event => { if (event.key === 'Escape' && !pending) closeForm(); }}>
          <label htmlFor="oa-cafe-name">Название кофейни</label>
          <div>
            <input id="oa-cafe-name" autoFocus required maxLength={100} disabled={pending === 'create'}
              placeholder="Например, На Иртышской" value={name} aria-invalid={!!createError}
              aria-describedby={createError ? 'oa-cafe-error' : 'oa-cafe-hint'}
              onChange={event => { setName(event.target.value); setCreateError(''); }} />
            <button type="submit" className="oa-add-cafe" disabled={!!pending || !name.trim()}>
              {pending === 'create' ? 'Добавляем…' : 'Добавить'}
            </button>
            <button type="button" disabled={!!pending} onClick={closeForm}>Отмена</button>
          </div>
          {createError ? <p id="oa-cafe-error" role="alert">{createError}</p>
            : <p id="oa-cafe-hint">Название сразу появится в списке адресов для заказа и в отчётах.</p>}
        </form>}
        <p role="status" className="oa-cafe-notice">{notice}</p>
        <div className="oa-tools">
          <div className="oa-filters" role="group" aria-label="Доступность кофеен">
            {filters.map((name, i) => <button key={name} aria-pressed={name === filter}
              onClick={() => setFilter(name)}>{name} <span>{counts[i]}</span></button>)}
          </div>
          <label className="oa-search">
            <MagnifyingGlassIcon aria-hidden="true" />
            <input type="search" aria-label="Поиск кофеен" placeholder="Найти кофейню" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
        </div>
        <div className="oa-cafes">
          {visible?.map(cafe => (
            <div className="oa-cafe" key={cafe.id}>
              <strong>{cafe.label}</strong>
              <span>{pending === cafe.id ? 'Сохранение…' : cafe.enabled ? 'Доступна' : 'Скрыта'}</span>
              <button type="button" role="switch" aria-checked={cafe.enabled} aria-label={cafe.label}
                disabled={!!pending} onClick={() => toggle(cafe)} />
            </div>
          ))}
        </div>
        {!visible?.length && <p className="oa-sub">Нет кофеен по выбранным условиям.</p>}
      </>}
    </section>
  );
}
