// Penyimpanan foto makanan (paket mingguan, sesi, dan menu sekali pesan) di storage lokal
// (storage/menu-photos, di-ignore git). Tipe file dideteksi dari magic bytes.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROOF_PHOTO_MAX_BYTES, type ProofPhotoMimeType } from '@lokala/shared';
import { detectImageType } from '../modules/courier/trips/proof-storage';

export const MENU_PHOTO_DIR = join(process.cwd(), 'storage', 'menu-photos');

const EXTENSION: Record<ProofPhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export type MenuPhotoValidation =
  | { ok: true; type: ProofPhotoMimeType; bytes: Uint8Array }
  | { ok: false; message: string };

export async function validateMenuPhotoFile(file: File): Promise<MenuPhotoValidation> {
  if (file.size <= 0) {
    return { ok: false, message: 'File foto kosong' };
  }
  if (file.size > PROOF_PHOTO_MAX_BYTES) {
    return { ok: false, message: 'Ukuran foto melebihi 5 MB' };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) {
    return { ok: false, message: 'Foto harus berformat JPEG, PNG, atau WebP' };
  }
  return { ok: true, type, bytes };
}

export async function saveMenuPhoto(type: ProofPhotoMimeType, bytes: Uint8Array): Promise<string> {
  await mkdir(MENU_PHOTO_DIR, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${EXTENSION[type]}`;
  await writeFile(join(MENU_PHOTO_DIR, name), bytes, { flag: 'wx' });
  return name;
}

export async function readMenuPhoto(
  name: string,
): Promise<{ bytes: Buffer; type: ProofPhotoMimeType } | null> {
  if (!/^[0-9a-f]{32}\.(jpg|png|webp)$/.test(name)) return null;
  try {
    const bytes = await readFile(join(MENU_PHOTO_DIR, name));
    const type = detectImageType(bytes);
    return type ? { bytes, type } : null;
  } catch {
    return null;
  }
}

export async function deleteMenuPhoto(name: string | null | undefined): Promise<void> {
  if (!name || !/^[0-9a-f]{32}\.(jpg|png|webp)$/.test(name)) return;
  try {
    await unlink(join(MENU_PHOTO_DIR, name));
  } catch {
    // Abaikan jika file sudah tidak ada
  }
}
