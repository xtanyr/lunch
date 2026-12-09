import { unzipSync, zipSync } from 'fflate';
import XLSX from 'xlsx';
import { readSupplierMenu } from './omskSupplierMenu.ts';

function checkedArchive(input) {
  let total = 0;
  const names = new Set();
  const files = unzipSync(input, {
    filter({ name, size, originalSize }) {
      total += Math.max(size, originalSize);
      if (total > 32 * 1024 * 1024 || names.size >= 1024 || names.has(name)
        || name === '__proto__' || name.includes('..') || name.includes('\\')) {
        throw new Error('Invalid workbook archive');
      }
      names.add(name);
      return true;
    },
  });
  if (!Object.hasOwn(files, '[Content_Types].xml') || !Object.hasOwn(files, 'xl/workbook.xml')) {
    throw new Error('Expected an XLSX workbook');
  }
  // Hyperlinks are never used by the importer. Reject range links before SheetJS
  // materializes every cell, and discard ordinary links from the parser input.
  for (const [name, data] of Object.entries(files)) {
    if (!name.endsWith('.xml')) continue;
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(data);
    const stripped = xml.replace(/<(?:\w+:)?hyperlink\b[^>]*>/gi, tag => {
      if (!/\bref\s*=\s*["'][A-Z]{1,3}\d{1,7}["']/i.test(tag)) throw new Error('Invalid hyperlink range');
      return '';
    });
    if (xml !== stripped) files[name] = Buffer.from(stripped);
  }
  // Only parse the exact entries that passed the limits, never the original ZIP.
  return Buffer.from(zipSync(files, { level: 0 }));
}

function readRows(buffer, kind, selected) {
  const sheets = XLSX.read(buffer, { bookSheets: true }).SheetNames;
  const sheet = selected ?? sheets[0];
  if (!sheets.includes(sheet)) throw new Error('Missing worksheet');
  const garnishes = sheets.find(name => /гарнир|garnish/i.test(name));
  const sauces = sheets.find(name => /соус|sauce/i.test(name));
  const indices = (kind === 'supplier' ? [sheet] : [garnishes, sauces].filter(Boolean))
    .map(name => sheets.indexOf(name));
  const workbook = XLSX.read(buffer, { sheets: indices });
  function rows(name, options) {
    if (!name) return [];
    const ws = workbook.Sheets[name];
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    if (range.e.r >= 10000 || range.e.c >= 256) throw new Error('Worksheet too large');
    return XLSX.utils.sheet_to_json(ws, options);
  }
  return kind === 'supplier'
    ? readSupplierMenu({ sheets, sheet, rows: rows(sheet, { header: 1, blankrows: true, range: 0 }) })
    : { garnishesData: rows(garnishes), saucesData: rows(sauces) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const archive = checkedArchive(Buffer.concat(chunks));
const result = readRows(archive, process.argv[2], JSON.parse(process.argv[3]));
process.stdout.write(JSON.stringify(result));
