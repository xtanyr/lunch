import { useRef, useState } from 'react';
import { useTheme } from '../theme/ThemeContext';
import type { SupplierDish } from '../server/omskSupplierMenu';

const labels = {
  salad: 'Салаты', hot: 'Вторые блюда', soup: 'Супы', broth: 'Бульоны', garnish: 'Гарниры',
  sauce: 'Соусы', pastry: 'Выпечка', vegan: 'Дополнительные блюда',
};
type Preview = { sheets: string[]; sheet: string; items: SupplierDish[]; errors: string[] };
type Props = { onSaved: () => Promise<void> };

async function upload(file: File, action: 'preview' | 'apply', params: Record<string, string>) {
  const res = await fetch(`/api/omsk/import/supplier/${action}?${new URLSearchParams(params)}`, {
    method: 'POST', credentials: 'same-origin', body: file,
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  });
  if (res.status === 401) throw Error('Сессия истекла. Войдите в админку снова.');
  if (res.status === 413) throw Error('Файл превышает 10 МБ.');
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Не удалось загрузить файл.');
  return data;
}

export default function OmskSupplierImport({ onSaved }: Props) {
  const { palette } = useTheme();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const field = { backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, color: palette.colors.text };

  async function inspect(nextFile: File | null, sheet?: string) {
    setFile(nextFile);
    setPreview(null);
    setError('');
    setMessage('');
    if (!nextFile) return;
    setBusy(true);
    try {
      setPreview(await upload(nextFile, 'preview', sheet === undefined ? {} : { sheet }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.');
    } finally { setBusy(false); }
  }

  async function apply() {
    if (!file || !preview || preview.errors.length) return;
    setBusy(true);
    setError('');
    try {
      const { added, reused, hidden } = await upload(file, 'apply', { sheet: preview.sheet });
      setMessage(`Меню заменено по листу «${preview.sheet}». Новых позиций — ${added}, совпавших — ${reused}, скрытых — ${hidden}.`);
      setPreview(null);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить меню.');
    } finally { setBusy(false); }
  }

  return <section className="space-y-3 rounded-lg border p-4" style={field}>
    <h3 className="font-bold">Загрузка меню поставщика</h3>
    <label className="block">Файл поставщика (.xlsx)
      <input ref={fileInput} className="block w-full mt-1" type="file" accept=".xlsx" disabled={busy}
        onChange={e => void inspect(e.target.files?.[0] ?? null)} />
    </label>
    {preview && <>
      <div className="flex flex-wrap gap-4">
        <label className="min-w-0 max-w-full">Лист Excel
          <select className="block max-w-full border rounded p-2" style={field} disabled={busy}
            value={preview.sheet} onChange={e => void inspect(file, e.target.value)}>
            {preview.sheets.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {preview.errors.length > 0 && <div role="alert">
        <strong>Лист требует проверки</strong>
        <ul>{preview.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
      </div>}
      {preview.items.length > 0 && <details>
        <summary className="cursor-pointer">Посмотреть состав меню ({preview.items.length})</summary>
        <div className="overflow-auto max-h-80 mt-2">
          <table className="text-sm text-left"><thead><tr>
            {['Раздел', 'Блюдо', 'Состав', 'Вес, г', 'Цена, ₽', 'ккал', 'Б, г', 'Ж, г', 'У, г'].map(h =>
              <th className="p-2" key={h}>{h}</th>)}
          </tr></thead><tbody>{preview.items.map(d => <tr key={d.category + ':' + d.name}>
            {[labels[d.category], d.name + (d.isVegan ? ' · Веган' : d.isVegetarian ? ' · Вегетарианское' : ''),
              d.composition || '—', d.grams, d.price, d.calories, d.protein, d.fats, d.carbs].map((v, i) =>
              <td className="p-2 border-t align-top" key={i}>{v ?? '—'}</td>)}
          </tr>)}</tbody></table>
        </div>
      </details>}
      {!preview.errors.length && <>
        <p className="text-sm">После замены во всех разделах останутся только позиции с выбранного листа. Прежние заказы и цены сохранятся в истории.</p>
        <button type="button" className="px-4 py-2 rounded text-white disabled:opacity-50"
          style={{ backgroundColor: palette.colors.primary }} disabled={busy} onClick={() => void apply()}>
          Заменить меню ({preview.items.length} поз.)
        </button>
      </>}
    </>}
    {busy && <p role="status">Обработка файла…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
