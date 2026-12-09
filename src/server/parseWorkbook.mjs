import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('./workbookWorker.mjs', import.meta.url));
let running = 0;

// Keep decompression, XML parsing and sheet expansion outside the shared API process.
export async function parseWorkbook(buffer, kind, sheet) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50
    || (sheet !== undefined && sheet.length > 255)) throw new Error('Invalid XLSX input');
  if (running >= 2) throw new Error('Workbook parser busy');
  running++;
  try {
    const output = await new Promise((resolve, reject) => {
      const child = execFile(process.execPath, [
        '--max-old-space-size=192', '--import', import.meta.resolve('tsx'), worker, kind, JSON.stringify(sheet ?? null),
      ], { timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout) => error ? reject(error) : resolve(stdout));
      // A rejected workbook may close stdin before the parent finishes writing.
      child.stdin.on('error', () => child.kill('SIGKILL'));
      child.stdin.end(buffer);
    });
    return JSON.parse(output);
  } finally {
    running--;
  }
}
