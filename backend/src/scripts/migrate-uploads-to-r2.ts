import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { getUploadKey, uploadStorage } from '../common/storage/upload-storage';

const uploadDirectory = resolve('uploads');
const businessDirectories = [
  'date-print-templates',
  'equipment-monitoring-records',
  'production-order-attachments',
  'production-order-date-checks',
  'production-order-deviations',
  'production-order-material-process-summaries',
  'production-order-mixing-record-parameters',
  'production-order-post-homogenization-granule-checks',
  'production-order-post-preparation-solution-checks',
  'production-order-pre-secondary-packaging-checks',
  'production-order-production-guides',
  'production-order-sensory-checks',
  'production-order-steam-sterilization-checks',
  'production-order-ten-unit-sensory-checks',
  'production-order-volume-checks',
  'production-order-weighing-record-details',
  'production-order-weighing-record-lot-checks',
  'warehouse-receipt-items',
  'warehouse-verification-records',
];
const mimeTypes: Record<string, string> = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
};

async function collect(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.endsWith('.tmp')) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function migrate(path: string) {
  const key = getUploadKey(path);
  const bytes = await readFile(path);
  const uploaded = await uploadStorage.copyToR2IfMissing(
    key,
    bytes,
    mimeTypes[extname(path).toLowerCase()] ?? 'application/octet-stream',
  );
  const file = await uploadStorage.openR2(key);
  if (!file) throw new Error('Object is missing after copy');
  const hash = createHash('sha256');
  for await (const chunk of file.stream) hash.update(chunk);
  if (hash.digest('hex') !== createHash('sha256').update(bytes).digest('hex')) {
    throw new Error('R2 and local content differ');
  }
  return uploaded;
}

async function main() {
  const directories = await readdir(uploadDirectory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of directories) {
    if (entry.isDirectory() && businessDirectories.includes(entry.name)) {
      files.push(...await collect(join(uploadDirectory, entry.name)));
    }
  }

  console.log(`Found ${files.length} business upload files in ${uploadDirectory}`);
  if (process.argv.includes('--dry-run')) return;

  let copied = 0;
  let existing = 0;
  let failed = 0;
  const remaining = files.values();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (const path of remaining) {
      try {
        if (await migrate(path)) copied++;
        else existing++;
      } catch (error) {
        failed++;
        console.error(`Failed ${getUploadKey(path)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }));
  console.log(`Verified ${copied + existing}. Copied ${copied}, already present ${existing}, failed ${failed}.`);
  if (failed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
