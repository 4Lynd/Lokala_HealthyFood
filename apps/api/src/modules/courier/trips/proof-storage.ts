// Penyimpanan foto bukti terkirim di storage privat (storage/delivery-proofs, di-ignore git).
// Tipe file ditentukan dari magic bytes, bukan dari header/nama file kiriman klien.
// Path file tidak pernah dikirim ke klien; foto hanya dibaca lewat endpoint ber-otorisasi.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROOF_PHOTO_MAX_BYTES, type ProofPhotoMimeType } from '@lokala/shared';

export const PROOF_DIR = join(process.cwd(), 'storage', 'delivery-proofs');

const EXTENSION: Record<ProofPhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((value, i) => bytes[offset + i] === value);
}

/** Deteksi tipe gambar dari magic bytes; null bila bukan JPEG/PNG/WebP. */
export function detectImageType(bytes: Uint8Array): ProofPhotoMimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  // WebP: "RIFF" .... "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }
  return null;
}

export type ProofValidation =
  | { ok: true; type: ProofPhotoMimeType; bytes: Uint8Array }
  | { ok: false; message: string };

export async function validateProofFile(file: File): Promise<ProofValidation> {
  if (file.size <= 0) {
    return { ok: false, message: 'Foto bukti kosong' };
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

/** Simpan foto dengan nama acak; mengembalikan nama file relatif (bukan path absolut). */
export async function saveProofPhoto(type: ProofPhotoMimeType, bytes: Uint8Array): Promise<string> {
  await mkdir(PROOF_DIR, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${EXTENSION[type]}`;
  await writeFile(join(PROOF_DIR, name), bytes, { flag: 'wx' });
  return name;
}

/** Baca foto dari storage. Nama file dari DB diperiksa agar tidak bisa keluar dari folder. */
export async function readProofPhoto(name: string): Promise<{ bytes: Buffer; type: ProofPhotoMimeType } | null> {
  if (!/^[0-9a-f]{32}\.(jpg|png|webp)$/.test(name)) return null;
  try {
    const bytes = await readFile(join(PROOF_DIR, name));
    const type = detectImageType(bytes);
    return type ? { bytes, type } : null;
  } catch {
    return null;
  }
}
