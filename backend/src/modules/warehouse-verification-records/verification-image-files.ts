import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  createImageThumbnail,
  removeImageAndThumbnail,
  resolvePreferredImageFile,
} from 'src/common/utils/image-thumbnail.util';
import {
  receiptAttachmentUploadOptions,
  validateReceiptAttachment,
} from '../warehouse-receipt-items/receipt-attachment-files';

export const MAX_VERIFICATION_IMAGES_PER_UPLOAD = 50;
export const verificationImageUploadOptions = {
  ...receiptAttachmentUploadOptions,
  limits: {
    ...receiptAttachmentUploadOptions.limits,
    files: MAX_VERIFICATION_IMAGES_PER_UPLOAD,
  },
};

const directory = resolve(
  process.cwd(),
  'uploads',
  'warehouse-verification-records',
);
const extensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
} as const;
const imageKeyPattern = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;

export async function removeVerificationImages(
  images: { storage_key: string }[],
) {
  await Promise.all(
    images.map(({ storage_key }) => {
      if (!imageKeyPattern.test(storage_key)) return;
      return removeImageAndThumbnail(resolve(directory, storage_key));
    }),
  );
}

export async function saveVerificationImages<T>(
  files: Express.Multer.File[],
  userId: number,
  save: (
    images: {
      storage_key: string;
      original_filename: string;
      uploaded_by_id: number;
    }[],
  ) => Promise<T>,
) {
  await Promise.all(files.map(validateReceiptAttachment));
  const images = files.map((file) => ({
    storage_key: `${randomUUID()}.${extensions[file.mimetype as keyof typeof extensions]}`,
    original_filename: file.originalname,
    uploaded_by_id: userId,
  }));
  try {
    if (images.length) await mkdir(directory, { recursive: true });
    for (const [index, image] of images.entries()) {
      const path = resolve(directory, image.storage_key);
      await writeFile(path, files[index].buffer, { flag: 'wx' });
      await createImageThumbnail(path);
    }
    return await save(images);
  } catch (error) {
    await removeVerificationImages(images);
    throw error;
  }
}

export function findVerificationImage(storageKey: string, thumbnail: boolean) {
  if (!imageKeyPattern.test(storageKey)) return null;
  const mimeType = Object.entries(extensions).find(([, extension]) =>
    storageKey.endsWith(`.${extension}`),
  )![0];
  return resolvePreferredImageFile(resolve(directory, storageKey), mimeType, {
    preferThumbnail: thumbnail,
  });
}
