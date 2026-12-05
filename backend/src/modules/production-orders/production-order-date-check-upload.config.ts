import { BadRequestException, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { readFile, stat, unlink } from 'fs/promises';
import { tmpdir } from 'node:os';
import { diskStorage } from 'multer';
import { uploadStorage, usesR2UploadStorage } from '../../common/storage/upload-storage';
import { basename, extname, join, resolve, sep } from 'path';
import {
  createImageThumbnail,
  getImageThumbnailPath,
  removeImageAndThumbnail,
  resolvePreferredImageFile,
  thumbnailDiskStorage,
} from '../../common/utils/image-thumbnail.util';

type DateCheckUploadFileMetadata = Pick<
  Express.Multer.File,
  'fieldname' | 'mimetype' | 'originalname'
>;

export const PRODUCTION_ORDER_DATE_CHECK_IMAGE_ROUTE =
  '/production-orders/date-checks/images';
export const PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_ROUTE =
  '/production-orders/date-checks/request-files';

const DATE_CHECK_UPLOAD_PREFIX = 'production-order-date-checks';
const logger = new Logger('ProductionOrderDateCheckStorage');

const PRODUCTION_ORDER_DATE_CHECK_UPLOAD_DIR = join(
  process.cwd(),
  'uploads',
  DATE_CHECK_UPLOAD_PREFIX,
);
export const PRODUCTION_ORDER_DATE_CHECK_IMAGE_UPLOAD_DIR = join(
  PRODUCTION_ORDER_DATE_CHECK_UPLOAD_DIR,
  'images',
);
export const PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_UPLOAD_DIR = join(
  PRODUCTION_ORDER_DATE_CHECK_UPLOAD_DIR,
  'request-files',
);

export const MAX_DATE_CHECK_IMAGE_COUNT = 10;

const MAX_DATE_CHECK_FILE_SIZE_IN_BYTES = 20 * 1024 * 1024;

const IMAGE_EXTENSIONS_BY_MIME_TYPE = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const REQUEST_FILE_EXTENSIONS_BY_MIME_TYPE = new Map([
  ['application/pdf', '.pdf'],
  ['application/msword', '.doc'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
  ['application/vnd.ms-excel', '.xls'],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xlsx',
  ],
  ['text/plain', '.txt'],
  ['text/csv', '.csv'],
  ...Array.from(IMAGE_EXTENSIONS_BY_MIME_TYPE),
]);

const REQUEST_FILE_MIME_TYPES_BY_EXTENSION = new Map(
  Array.from(REQUEST_FILE_EXTENSIONS_BY_MIME_TYPE, ([mimeType, extension]) => [
    extension,
    mimeType,
  ]),
);
REQUEST_FILE_MIME_TYPES_BY_EXTENSION.set('.jpeg', 'image/jpeg');

const IMAGE_MIME_TYPES_BY_EXTENSION = new Map(
  Array.from(IMAGE_EXTENSIONS_BY_MIME_TYPE, ([mimeType, extension]) => [
    extension,
    mimeType,
  ]),
);
IMAGE_MIME_TYPES_BY_EXTENSION.set('.jpeg', 'image/jpeg');

const ensureProductionOrderDateCheckUploadDirs = () => {
  mkdirSync(PRODUCTION_ORDER_DATE_CHECK_IMAGE_UPLOAD_DIR, {
    recursive: true,
  });
  mkdirSync(PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_UPLOAD_DIR, {
    recursive: true,
  });
};

const getUploadDestination = (fieldName: string) => {
  if (fieldName === 'request_file') {
    return PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_UPLOAD_DIR;
  }

  return PRODUCTION_ORDER_DATE_CHECK_IMAGE_UPLOAD_DIR;
};

const normalizeOriginalFilename = (originalName: string) => {
  const utf8Filename = Buffer.from(originalName, 'latin1').toString('utf8');

  if (utf8Filename.includes('\uFFFD')) {
    return originalName;
  }

  return utf8Filename;
};

const getStoredExtension = (file: DateCheckUploadFileMetadata) => {
  const originalName = normalizeOriginalFilename(file.originalname);

  if (file.fieldname === 'request_file') {
    return (
      REQUEST_FILE_EXTENSIONS_BY_MIME_TYPE.get(file.mimetype) ??
      extname(originalName).toLowerCase()
    );
  }

  return (
    IMAGE_EXTENSIONS_BY_MIME_TYPE.get(file.mimetype) ??
    extname(originalName).toLowerCase()
  );
};

const getOriginalNameSegment = (originalName: string) => {
  const normalizedFilename = basename(
    normalizeOriginalFilename(originalName).replace(/\\/g, '/'),
  );
  const originalExtension = extname(normalizedFilename);
  const originalBaseName = originalExtension
    ? normalizedFilename.slice(0, -originalExtension.length)
    : normalizedFilename;

  const sanitizedBaseName = originalBaseName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/[.-]+$/, '')
    .slice(0, 120);

  return sanitizedBaseName || 'file';
};

export const getDateCheckUploadStoredFilename = (
  file: DateCheckUploadFileMetadata,
) =>
  `${getOriginalNameSegment(file.originalname)}-${randomUUID()}${getStoredExtension(file)}`;

const getRequestFileExtension = (file: Express.Multer.File) =>
  extname(normalizeOriginalFilename(file.originalname)).toLowerCase();

const isAllowedRequestFile = (file: Express.Multer.File) =>
  REQUEST_FILE_EXTENSIONS_BY_MIME_TYPE.has(file.mimetype) ||
  REQUEST_FILE_MIME_TYPES_BY_EXTENSION.has(getRequestFileExtension(file));

const localStorage = thumbnailDiskStorage(
  {
    destination: (_req, file, callback) => {
      ensureProductionOrderDateCheckUploadDirs();
      callback(null, getUploadDestination(file.fieldname));
    },
    filename: (_req, file, callback) => {
      callback(null, getDateCheckUploadStoredFilename(file));
    },
  },
  { shouldCreateThumbnail: (file) => file.fieldname !== 'request_file' },
);

const stagingStorage = diskStorage({
  destination: tmpdir(),
  filename: (_req, file, callback) => {
    callback(null, getDateCheckUploadStoredFilename(file));
  },
});

const getMulterStorage = () =>
  usesR2UploadStorage() ? stagingStorage : localStorage;

export const productionOrderDateCheckUploadOptions = {
  storage: {
    _handleFile: (...args: Parameters<typeof localStorage._handleFile>) =>
      getMulterStorage()._handleFile(...args),
    _removeFile: (...args: Parameters<typeof localStorage._removeFile>) =>
      getMulterStorage()._removeFile(...args),
  },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname === 'request_file') {
      if (!isAllowedRequestFile(file)) {
        callback(
          new BadRequestException(
            'request_file must be PDF, Word, Excel, TXT, CSV, JPG, PNG, WEBP, or GIF',
          ),
          false,
        );
        return;
      }

      callback(null, true);
      return;
    }

    if (!IMAGE_EXTENSIONS_BY_MIME_TYPE.has(file.mimetype)) {
      callback(
        new BadRequestException('images must be JPG, PNG, WEBP, or GIF images'),
        false,
      );
      return;
    }

    callback(null, true);
  },
  limits: {
    fileSize: MAX_DATE_CHECK_FILE_SIZE_IN_BYTES,
  },
};

export const getDateCheckRequestFilePath = (file?: Express.Multer.File) => {
  if (!file) {
    return undefined;
  }

  return `${PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_ROUTE}/${file.filename}`;
};

export const getDateCheckImagePath = (file?: Express.Multer.File) => {
  if (!file) {
    return undefined;
  }

  return `${PRODUCTION_ORDER_DATE_CHECK_IMAGE_ROUTE}/${file.filename}`;
};

export const getDateCheckImagePaths = (files?: Express.Multer.File[]) =>
  files
    ?.map((file) => getDateCheckImagePath(file))
    .filter((imagePath): imagePath is string => Boolean(imagePath)) ?? [];

const getSafeFilename = (filename: string) => {
  const normalizedFilename = filename.trim();

  if (
    normalizedFilename === '' ||
    normalizedFilename === '.' ||
    normalizedFilename === '..' ||
    /[/\\:\x00-\x1f]/.test(normalizedFilename) ||
    basename(normalizedFilename) !== normalizedFilename
  ) {
    return null;
  }

  return normalizedFilename;
};

const getStoredFilename = (
  filePath: string | null | undefined,
  route: string,
) => {
  if (!filePath?.startsWith(`${route}/`)) {
    return null;
  }

  return getSafeFilename(filePath.slice(route.length + 1));
};

const getResolvedFilePath = (filename: string, uploadDir: string) => {
  const safeFilename = getSafeFilename(filename);

  if (!safeFilename) {
    return null;
  }

  const resolvedUploadDir = resolve(uploadDir);
  const filePath = resolve(resolvedUploadDir, safeFilename);

  if (!filePath.startsWith(`${resolvedUploadDir}${sep}`)) {
    return null;
  }

  return filePath;
};

const resolveStoredFile = async (
  filename: string,
  uploadDir: string,
  mimeTypesByExtension: Map<string, string>,
) => {
  const filePath = getResolvedFilePath(filename, uploadDir);
  const contentType =
    mimeTypesByExtension.get(extname(filename).toLowerCase()) ??
    'application/octet-stream';

  if (!filePath) {
    return null;
  }

  const fileStat = await stat(filePath).catch(() => null);

  if (!fileStat?.isFile()) {
    return null;
  }

  return {
    contentType,
    filePath,
    size: fileStat.size,
  };
};

export const getDateCheckImageLookupPaths = (filename: string) => {
  const safeFilename = getSafeFilename(filename);

  return safeFilename
    ? [`${PRODUCTION_ORDER_DATE_CHECK_IMAGE_ROUTE}/${safeFilename}`]
    : [];
};

export const getDateCheckRequestFileLookupPaths = (filename: string) => {
  const safeFilename = getSafeFilename(filename);

  return safeFilename
    ? [`${PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_ROUTE}/${safeFilename}`]
    : [];
};

const getImageKey = (filename: string) =>
  `${DATE_CHECK_UPLOAD_PREFIX}/images/${filename}`;
const getRequestFileKey = (filename: string) =>
  `${DATE_CHECK_UPLOAD_PREFIX}/request-files/${filename}`;

const getContentType = (filename: string, mimeTypes: Map<string, string>) =>
  mimeTypes.get(extname(filename).toLowerCase()) ?? 'application/octet-stream';

async function openCloudFile(key: string, contentType: string) {
  const object = await uploadStorage.openR2(key);
  return object && { ...object, contentType };
}

export const resolveDateCheckImageFile = async (
  filename: string,
  original = false,
) => {
  const safeFilename = getSafeFilename(filename);
  if (!safeFilename) return null;

  const filePath = getResolvedFilePath(safeFilename, PRODUCTION_ORDER_DATE_CHECK_IMAGE_UPLOAD_DIR);
  return filePath
    ? resolvePreferredImageFile(
        filePath,
        getContentType(safeFilename, IMAGE_MIME_TYPES_BY_EXTENSION),
        { preferThumbnail: !original },
      )
    : null;
};

export async function resolveDateCheckRequestFile(filename: string) {
  const safeFilename = getSafeFilename(filename);
  if (!safeFilename) return null;

  if (usesR2UploadStorage()) {
    const file = await openCloudFile(
      getRequestFileKey(safeFilename),
      getContentType(safeFilename, REQUEST_FILE_MIME_TYPES_BY_EXTENSION),
    );
    if (file) return file;
  }

  return resolveStoredFile(
    safeFilename,
    PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_UPLOAD_DIR,
    REQUEST_FILE_MIME_TYPES_BY_EXTENSION,
  );
}

export async function publishDateCheckFiles(files: Express.Multer.File[]) {
  if (!usesR2UploadStorage()) return;

  for (const file of files) {
    if (file.fieldname === 'request_file') {
      await uploadStorage.write(
        getRequestFileKey(file.filename),
        await readFile(file.path),
        getContentType(file.filename, REQUEST_FILE_MIME_TYPES_BY_EXTENSION),
      );
      await unlink(file.path);
      continue;
    }

    const thumbnailPath = await createImageThumbnail(file.path).catch(() => {
      throw new BadRequestException('Invalid or corrupt image');
    });
    const key = getImageKey(file.filename);
    await uploadStorage.write(key, await readFile(file.path), file.mimetype);
    await uploadStorage.write(
      getImageThumbnailPath(key),
      await readFile(thumbnailPath),
      'image/webp',
    );
    await removeImageAndThumbnail(file.path);
  }
}

async function cleanupCloudKeys(keys: string[]) {
  if (!usesR2UploadStorage()) return;

  await Promise.all(keys.map(async (key) => {
    try {
      await uploadStorage.remove(key);
    } catch (error) {
      logger.error(`Could not clean up date check object ${key}`, error);
    }
  }));
}

export const removeUploadedDateCheckFile = async (file?: Express.Multer.File) => {
  if (!file?.path) return;

  if (file.fieldname === 'request_file') {
    await unlink(file.path).catch(() => undefined);
    await cleanupCloudKeys([getRequestFileKey(file.filename)]);
    return;
  }

  await removeImageAndThumbnail(file.path);
  const key = getImageKey(file.filename);
  await cleanupCloudKeys([key, getImageThumbnailPath(key)]);
};

export const removeUploadedDateCheckFiles = async (files?: Express.Multer.File[]) => {
  await Promise.all(files?.map(removeUploadedDateCheckFile) ?? []);
};

export async function removeStoredDateCheckRequestFile(requestFilePath?: string | null) {
  const filename = getStoredFilename(requestFilePath, PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_ROUTE);
  if (!filename) return;
  const filePath = getResolvedFilePath(filename, PRODUCTION_ORDER_DATE_CHECK_REQUEST_FILE_UPLOAD_DIR);

  if (filePath) await unlink(filePath).catch(() => undefined);
  await cleanupCloudKeys([getRequestFileKey(filename)]);
}

export async function removeStoredDateCheckImage(imagePath?: string | null) {
  const filename = getStoredFilename(imagePath, PRODUCTION_ORDER_DATE_CHECK_IMAGE_ROUTE);
  if (!filename) return;
  const filePath = getResolvedFilePath(filename, PRODUCTION_ORDER_DATE_CHECK_IMAGE_UPLOAD_DIR);

  if (filePath) await removeImageAndThumbnail(filePath);
  const key = getImageKey(filename);
  await cleanupCloudKeys([key, getImageThumbnailPath(key)]);
}

export const removeStoredDateCheckImages = async (
  imagePaths?: Array<string | null | undefined>,
) => {
  await Promise.all(imagePaths?.map(removeStoredDateCheckImage) ?? []);
};
