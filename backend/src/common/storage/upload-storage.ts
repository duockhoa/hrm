import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, realpath, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { Logger } from '@nestjs/common';

const logger = new Logger('UploadStorage');

export type ResolvedUploadFile = { size: number } & (
  | { filePath: string }
  | { stream: Readable }
);

export function getUploadKey(filePath: string) {
  const key = relative(resolve(process.cwd(), 'uploads'), filePath);
  if (!key || isAbsolute(key) || key === '..' || key.startsWith(`..${sep}`)) {
    throw new Error('File is outside the uploads directory');
  }
  const normalized = key.split(sep).join('/');
  validateKey(normalized);
  return normalized;
}

export function openUploadStream(file: ResolvedUploadFile) {
  return 'stream' in file ? file.stream : createReadStream(file.filePath);
}

export async function readUploadFile(file: ResolvedUploadFile, localDirectory: string) {
  if ('stream' in file) return buffer(file.stream);

  const [directory, filePath] = await Promise.all([
    realpath(localDirectory),
    realpath(file.filePath),
  ]);
  if (!filePath.startsWith(directory + sep)) {
    throw new Error('File is outside the upload directory');
  }
  return readFile(filePath);
}

function hasCode(error: unknown, code: string) {
  return error instanceof Error && 'code' in error && error.code === code;
}

export function usesR2UploadStorage() {
  const driver = process.env.UPLOAD_STORAGE_DRIVER || 'local';
  if (driver !== 'local' && driver !== 'r2') {
    throw new Error('UPLOAD_STORAGE_DRIVER must be local or r2');
  }
  return driver === 'r2';
}

function validateKey(key: string) {
  if (
    /[\\:\x00-\x1f]/.test(key) ||
    key.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error('Invalid upload storage key');
  }
}

let r2Client: S3Client | undefined;

function getR2() {
  const {
    R2_BUCKET: Bucket,
    R2_ENDPOINT: endpoint,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (!Bucket || !endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('R2 upload storage configuration is incomplete');
  }
  r2Client ??= new S3Client({
    endpoint,
    region: 'auto',
    credentials: { accessKeyId, secretAccessKey },
  });
  return { Bucket, client: r2Client };
}

async function getR2Object(key: string) {
  validateKey(key);
  const { Bucket, client } = getR2();
  try {
    const { Body, ContentLength } = await client.send(
      new GetObjectCommand({ Bucket, Key: key }),
    );
    if (!(Body instanceof Readable) || ContentLength === undefined) {
      if (Body instanceof Readable) Body.destroy();
      throw new Error('R2 returned an invalid object response');
    }
    return { stream: Body, size: ContentLength };
  } catch (error) {
    if (error instanceof Error && error.name === 'NoSuchKey') return null;
    throw error;
  }
}

export const uploadStorage = {
  openR2: getR2Object,

  async copyToR2IfMissing(key: string, bytes: Buffer, contentType: string) {
    validateKey(key);
    const { Bucket, client } = getR2();
    try {
      await client.send(new PutObjectCommand({
        Bucket, Key: key, Body: bytes, ContentType: contentType, IfNoneMatch: '*',
      }));
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'PreconditionFailed') return false;
      throw error;
    }
  },

  async write(key: string, bytes: Buffer, contentType: string) {
    validateKey(key);
    if (usesR2UploadStorage()) {
      const { Bucket, client } = getR2();
      await client.send(new PutObjectCommand({
        Bucket, Key: key, Body: bytes, ContentType: contentType,
      }));
      return;
    }
    const file = join(process.cwd(), 'uploads', key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  },

  async read(key: string): Promise<Buffer | null> {
    validateKey(key);
    if (usesR2UploadStorage()) {
      const object = await getR2Object(key);
      return object ? Buffer.from(await object.stream.transformToByteArray()) : null;
    }
    try {
      return await readFile(join(process.cwd(), 'uploads', key));
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return null;
      throw error;
    }
  },

  async remove(key: string) {
    validateKey(key);
    if (usesR2UploadStorage()) {
      const { Bucket, client } = getR2();
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
      return;
    }
    try {
      await unlink(join(process.cwd(), 'uploads', key));
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
    }
  },
};

export async function resolveUploadFile(diskPath: string): Promise<ResolvedUploadFile | null> {
  if (usesR2UploadStorage()) {
    const object = await uploadStorage.openR2(getUploadKey(diskPath));
    if (object) return object;
  }
  const info = await stat(diskPath).catch(() => null);
  return info?.isFile() ? { filePath: diskPath, size: info.size } : null;
}

export async function removeUploadFile(diskPath: string) {
  await unlink(diskPath).catch(() => undefined);
  if (!usesR2UploadStorage()) return;

  try {
    await uploadStorage.remove(getUploadKey(diskPath));
  } catch (error) {
    logger.error(`Could not clean up upload ${diskPath}`, error);
  }
}
