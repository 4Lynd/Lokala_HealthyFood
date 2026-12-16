// Private storage for manual payment proofs (storage/payment-proofs) and admin QRIS image
// (storage/payment-settings). Both directories are gitignored under storage/.
// File types are detected strictly from magic bytes (JPEG/PNG/WebP, max 5 MB).
// Disk paths and internal filenames are NEVER exposed to clients.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROOF_PHOTO_MAX_BYTES, type ProofPhotoMimeType } from '@lokala/shared';
import { detectImageType } from '../modules/courier/trips/proof-storage';

export const PAYMENT_PROOF_DIR = join(process.cwd(), 'storage', 'payment-proofs');
export const PAYMENT_SETTINGS_DIR = join(process.cwd(), 'storage', 'payment-settings');

const EXTENSION: Record<ProofPhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const SAFE_RANDOM_FILENAME_REGEX = /^[0-9a-f]{32}\.(jpg|png|webp)$/;

export type ImageUploadValidation =
  | { ok: true; type: ProofPhotoMimeType; bytes: Uint8Array }
  | { ok: false; message: string };

export async function validatePaymentImageFile(
  file: File,
  emptyLabel = 'File bukti pembayaran kosong',
): Promise<ImageUploadValidation> {
  if (file.size <= 0) {
    return { ok: false, message: emptyLabel };
  }
  if (file.size > PROOF_PHOTO_MAX_BYTES) {
    return { ok: false, message: 'Ukuran file melebihi batas maksimal 5 MB' };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) {
    return { ok: false, message: 'File harus berupa gambar berformat JPEG, PNG, atau WebP' };
  }
  return { ok: true, type, bytes };
}

async function saveImageToPrivateDir(
  dir: string,
  type: ProofPhotoMimeType,
  bytes: Uint8Array,
): Promise<string> {
  await mkdir(dir, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${EXTENSION[type]}`;
  await writeFile(join(dir, name), bytes, { flag: 'wx' });
  return name;
}

async function readImageFromPrivateDir(
  dir: string,
  name: string,
): Promise<{ bytes: Buffer; type: ProofPhotoMimeType } | null> {
  if (!SAFE_RANDOM_FILENAME_REGEX.test(name)) {
    return null;
  }
  try {
    const bytes = await readFile(join(dir, name));
    const type = detectImageType(bytes);
    return type ? { bytes, type } : null;
  } catch {
    return null;
  }
}

async function deleteImageFromPrivateDir(
  dir: string,
  name: string | null | undefined,
): Promise<void> {
  if (!name || !SAFE_RANDOM_FILENAME_REGEX.test(name)) {
    return;
  }
  try {
    await unlink(join(dir, name));
  } catch {
    // Ignore if file already does not exist.
  }
}

export async function savePaymentProofFile(
  type: ProofPhotoMimeType,
  bytes: Uint8Array,
): Promise<string> {
  return saveImageToPrivateDir(PAYMENT_PROOF_DIR, type, bytes);
}

export async function readPaymentProofFile(
  name: string,
): Promise<{ bytes: Buffer; type: ProofPhotoMimeType } | null> {
  return readImageFromPrivateDir(PAYMENT_PROOF_DIR, name);
}

export async function deletePaymentProofFile(name: string | null | undefined): Promise<void> {
  return deleteImageFromPrivateDir(PAYMENT_PROOF_DIR, name);
}

export async function savePaymentQrisFile(
  type: ProofPhotoMimeType,
  bytes: Uint8Array,
): Promise<string> {
  return saveImageToPrivateDir(PAYMENT_SETTINGS_DIR, type, bytes);
}

export async function readPaymentQrisFile(
  name: string,
): Promise<{ bytes: Buffer; type: ProofPhotoMimeType } | null> {
  return readImageFromPrivateDir(PAYMENT_SETTINGS_DIR, name);
}

export async function deletePaymentQrisFile(name: string | null | undefined): Promise<void> {
  return deleteImageFromPrivateDir(PAYMENT_SETTINGS_DIR, name);
}

