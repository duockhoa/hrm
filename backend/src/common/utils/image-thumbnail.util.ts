import { randomUUID } from 'crypto';
import { readFile, rename, stat, unlink } from 'fs/promises';
import multer, { diskStorage } from 'multer';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'path';
import sharp from 'sharp';
import { BadRequestException } from '@nestjs/common';
import {
  getUploadKey,
  removeUploadFile,
  ResolvedUploadFile,
  resolveUploadFile,
  uploadStorage,
  usesR2UploadStorage,
} from '../storage/upload-storage';

// Upload filenames are unique and may be deleted immediately on a failed save.
// Do not let libvips retain open file handles (which prevent unlink on Windows).
sharp.cache({ files: 0 });

// Collected by the global interceptor, which queues work only after the handler succeeds.
export const UPLOADED_THUMBNAIL_SOURCES = Symbol('uploaded-thumbnail-sources');
export const PUBLISHED_UPLOADS = Symbol('published-uploads');
export type ThumbnailUploadRequest = {
  [UPLOADED_THUMBNAIL_SOURCES]?: string[];
  [PUBLISHED_UPLOADS]?: Map<string, boolean>;
};

export const IMAGE_THUMBNAIL_MAX_SIZE = 640;
export const IMAGE_THUMBNAIL_QUALITY = 80;
export const IMAGE_THUMBNAIL_SUFFIX = '.thumb.webp';

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
]);

type ThumbnailDiskStorageOptions = {
  shouldCreateThumbnail?: (file: Express.Multer.File) => boolean;
};

type CreateImageThumbnailOptions = {
  tolerateCorruptInput?: boolean;
};

type ResolveImageFileOptions = {
  preferThumbnail?: boolean;
};

export type ResolvedImageFile = ResolvedUploadFile & { contentType: string };

export const isSupportedImageFilename = (filename: string) =>
  !filename.endsWith(IMAGE_THUMBNAIL_SUFFIX) &&
  SUPPORTED_IMAGE_EXTENSIONS.has(extname(filename).toLowerCase());

export const getImageThumbnailPath = (originalPath: string) => {
  const extension = extname(originalPath);
  const basePath = extension
    ? originalPath.slice(0, -extension.length)
    : originalPath;

  return `${basePath}${IMAGE_THUMBNAIL_SUFFIX}`;
};

const thumbnailPipeline = (
  source: string | Buffer,
  options: CreateImageThumbnailOptions = {},
) =>
  sharp(source, { failOn: options.tolerateCorruptInput ? 'none' : 'error' })
    .rotate()
    .resize({
      width: IMAGE_THUMBNAIL_MAX_SIZE,
      height: IMAGE_THUMBNAIL_MAX_SIZE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: IMAGE_THUMBNAIL_QUALITY });

export const createImageThumbnail = async (
  originalPath: string,
  options: CreateImageThumbnailOptions = {},
) => {
  const thumbnailPath = getImageThumbnailPath(originalPath);
  const temporaryPath = `${thumbnailPath}.${randomUUID()}.tmp`;

  try {
    await thumbnailPipeline(originalPath, options).toFile(temporaryPath);
    await rename(temporaryPath, thumbnailPath);
    // An upload may be deleted while Sharp is working. Do not resurrect its thumbnail.
    try {
      await stat(originalPath);
    } catch (error) {
      await unlink(thumbnailPath).catch(() => undefined);
      throw error;
    }
    return thumbnailPath;
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
};

export const removeImageAndThumbnail = async (originalPath: string) => {
  await unlink(originalPath).catch(() => undefined);
  await unlink(getImageThumbnailPath(originalPath)).catch(() => undefined);
};

export async function removeStoredImageAndThumbnail(originalPath: string) {
  await Promise.all([
    removeUploadFile(originalPath),
    removeUploadFile(getImageThumbnailPath(originalPath)),
  ]);
}

export async function storeUploadedImage(diskPath: string, bytes: Buffer, contentType: string) {
  const key = getUploadKey(diskPath);
  await uploadStorage.write(key, bytes, contentType);
  if (usesR2UploadStorage()) {
    const thumbnail = await thumbnailPipeline(bytes).toBuffer();
    await uploadStorage.write(getImageThumbnailPath(key), thumbnail, 'image/webp');
  } else {
    await createImageThumbnail(diskPath);
  }
}

export async function cleanupPublishedUploads(request: ThumbnailUploadRequest) {
  const uploads = request[PUBLISHED_UPLOADS];
  if (!uploads) return;
  await Promise.all(Array.from(uploads, ([path, hasThumbnail]) =>
    hasThumbnail ? removeStoredImageAndThumbnail(path) : removeUploadFile(path),
  ));
}

export const resolvePreferredImageFile = async (
  originalPath: string,
  originalContentType: string,
  options: ResolveImageFileOptions = {},
): Promise<ResolvedImageFile | null> => {
  const preferThumbnail = options.preferThumbnail ?? true;

  if (usesR2UploadStorage()) {
    const key = getUploadKey(originalPath);
    if (preferThumbnail) {
      const thumbnail = await uploadStorage.openR2(getImageThumbnailPath(key));
      if (thumbnail) return { ...thumbnail, contentType: 'image/webp' };
    }
    const original = await uploadStorage.openR2(key);
    if (original) return { ...original, contentType: originalContentType };
  }

  if (preferThumbnail) {
    const thumbnailPath = getImageThumbnailPath(originalPath);
    const thumbnailStat = await stat(thumbnailPath).catch(() => null);

    if (thumbnailStat?.isFile()) {
      return {
        contentType: 'image/webp',
        filePath: thumbnailPath,
        size: thumbnailStat.size,
      };
    }
  }

  const originalStat = await stat(originalPath).catch(() => null);
  if (!originalStat?.isFile()) {
    return null;
  }

  return {
    contentType: originalContentType,
    filePath: originalPath,
    size: originalStat.size,
  };
};

function withR2Storage(
  local: multer.StorageEngine,
  options: multer.DiskStorageOptions,
  shouldCreateThumbnail: (file: Express.Multer.File) => boolean,
): multer.StorageEngine {
  const staging = diskStorage({ ...options, destination: tmpdir() });
  return {
    _handleFile(request, file, callback) {
      if (!usesR2UploadStorage()) {
        local._handleFile(request, file, callback);
        return;
      }
      const getDestination = options.destination;
      if (typeof getDestination !== 'function') {
        callback(new Error('Upload storage requires an upload destination'));
        return;
      }
      getDestination(request, file, (destinationError, destination) => {
        if (destinationError) return callback(destinationError);
        staging._handleFile(request, file, (error, info) => {
          const stagingPath = info?.path ?? file.path;
          if (error || !info?.path || !info.filename) {
            if (stagingPath) {
              void unlink(stagingPath).catch(() => undefined);
            }
            callback(error ?? new Error('Missing staged upload'));
            return;
          }
          const storedPath = join(destination, info.filename);
          const uploadRequest = request as ThumbnailUploadRequest;
          const withThumbnail = shouldCreateThumbnail(file);
          const save = async () => {
            if (request.aborted || (file.stream as { truncated?: boolean }).truncated) return;

            const bytes = await readFile(stagingPath);
            const thumbnail = withThumbnail
              ? await thumbnailPipeline(bytes).toBuffer().catch(() => {
                  throw new BadRequestException('Invalid or corrupt image');
                })
              : undefined;
            if (request.aborted) return;
            const key = getUploadKey(storedPath);
            (uploadRequest[PUBLISHED_UPLOADS] ??= new Map()).set(storedPath, withThumbnail);
            await uploadStorage.write(key, bytes, file.mimetype);
            if (thumbnail) {
              await uploadStorage.write(getImageThumbnailPath(key), thumbnail, 'image/webp');
            }
            if (request.aborted) throw new Error('Upload request was aborted');
          };
          void save().then(
            async () => {
              await unlink(stagingPath).catch(() => undefined);
              callback(null, { ...info, destination, path: storedPath });
            },
            async (publishError: unknown) => {
              await unlink(stagingPath).catch(() => undefined);
              if (uploadRequest[PUBLISHED_UPLOADS]?.delete(storedPath)) {
                if (withThumbnail) await removeStoredImageAndThumbnail(storedPath);
                else await removeUploadFile(storedPath);
              }
              callback(publishError);
            },
          );
        });
      });
    },
    _removeFile(request, file, callback) {
      if (!usesR2UploadStorage()) {
        local._removeFile(request, file, callback);
        return;
      }
      const uploads = (request as ThumbnailUploadRequest)[PUBLISHED_UPLOADS];
      const hasThumbnail = uploads?.get(file.path);
      if (hasThumbnail === undefined) {
        if (file.path && dirname(file.path) === tmpdir()) {
          staging._removeFile(request, file, callback);
        } else {
          callback(null);
        }
        return;
      }
      uploads?.delete(file.path);
      const remove = hasThumbnail
        ? removeStoredImageAndThumbnail(file.path)
        : removeUploadFile(file.path);
      void remove.then(() => callback(null), callback);
    },
  };
}

export const uploadDiskStorage = (options: multer.DiskStorageOptions) =>
  withR2Storage(diskStorage(options), options, () => false);

export const thumbnailDiskStorage = (
  options: multer.DiskStorageOptions,
  thumbnailOptions: ThumbnailDiskStorageOptions = {},
): multer.StorageEngine => {
  const storage = diskStorage(options);
  const shouldCreateThumbnail =
    thumbnailOptions.shouldCreateThumbnail ??
    ((file: Express.Multer.File) =>
      SUPPORTED_IMAGE_MIME_TYPES.has(file.mimetype));

  const local: multer.StorageEngine = {
    _handleFile(request, file, callback) {
      storage._handleFile(request, file, (error, info) => {
        if (error || !info?.path || !shouldCreateThumbnail(file)) {
          callback(error, info);
          return;
        }

        // Decode all pixels to reject corrupt/truncated images, without WebP encoding.
        // Use a buffer for validation so a failed Sharp decode cannot retain a
        // source file handle and prevent the controller/Multer from cleaning up.
        void readFile(info.path)
          .then((bytes) => sharp(bytes, { failOn: 'error' }).stats())
          .then(() => {
            const uploadRequest = request as ThumbnailUploadRequest;
            (uploadRequest[UPLOADED_THUMBNAIL_SOURCES] ??= []).push(info.path!);
            callback(undefined, info);
          })
          .catch(async () => {
            await removeImageAndThumbnail(info.path!);
            callback(new BadRequestException('Invalid or corrupt image'));
          });
      });
    },
    _removeFile(request, file, callback) {
      const thumbnailPath = file.path ? getImageThumbnailPath(file.path) : null;

      storage._removeFile(request, file, (error) => {
        if (!thumbnailPath) {
          callback(error);
          return;
        }

        void unlink(thumbnailPath)
          .catch(() => undefined)
          .then(() => callback(error));
      });
    },
  };
  return withR2Storage(local, options, shouldCreateThumbnail);
};
