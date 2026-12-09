import { useEffect, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';

interface Cafe {
  id: string;
  label: string;
  enabled: boolean;
}

const filters = ['Все', 'Доступны', 'Скрыты'] as const;

export default function OmskCafes() {
  const [cafes, setCafes] = useState<Cafe[] | null>(null);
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
        if (!controller.signal.aborted) setCafes(list.sort((a, b) => a.label.localeCompare(b.label, 'ru')));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить кофейни.');
      });
    return () => controller.abort();
  }, [retry]);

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
      <h2>Кофейни</h2>
      <p className="oa-sub">Скрытые кофейни нельзя выбрать для нового заказа. Уже оформленные заказы останутся в истории и отчётах.</p>
      {error && <p role="alert">{error} <button className="underline" onClick={() => setRetry(n => n + 1)}>Обновить список</button></p>}
      {!cafes && !error && <p>Загрузка кофеен…</p>}
      {cafes && <>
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
        <p role="status" className="sr-only">{notice}</p>
      </>}
    </section>
  );
}
