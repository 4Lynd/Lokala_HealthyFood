// Invoice + PDF nota (M5).
// Source of truth: docs/PRD.md §6 P-07 (nomor INV/YYYY/MM/NNNNNN),
// P-11 (PDF di server, storage privat, signed URL berumur pendek, cek kepemilikan).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveSecret } from '../../lib/secrets';


const INVOICE_DIR = join(process.cwd(), 'storage', 'invoices');
const SIGNED_URL_SECRET = resolveSecret(
  'INVOICE_SIGNED_URL_SECRET',
  'dev-invoice-signed-url-secret-not-for-production',
);
const SIGNED_URL_TTL_MS = 15 * 60 * 1000; // 15 menit

if (!existsSync(INVOICE_DIR)) {
  mkdirSync(INVOICE_DIR, { recursive: true });
}

function escapePdfString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\n/g, '\\n');
}

function buildInvoicePdf({
  invoiceNo,
  issuedAt,
  umkmName,
  umkmAddress,
  customerName,
  customerAddress,
  orderId,
  method,
  amount,
  paidAt,
  items,
}: {
  invoiceNo: string;
  issuedAt: string;
  umkmName: string;
  umkmAddress: string;
  customerName: string;
  customerAddress: string;
  orderId: string;
  method: string;
  amount: number;
  paidAt?: Date | null;
  items: Array<{ label: string; amount: number }>;
}): Buffer {
  const lines: Array<string> = [];
  lines.push('BT /F1 16 Tf 50 780 Td (NOTA PEMBAYARAN) Tj ET');
  lines.push('BT /F1 10 Tf 50 760 Td (' + escapePdfString(`Nomor: ${invoiceNo}`) + ') Tj ET');
  lines.push('BT /F1 10 Tf 50 745 Td (' + escapePdfString(`Tanggal: ${issuedAt}`) + ') Tj ET');
  lines.push('BT /F1 10 Tf 50 730 Td (' + escapePdfString(`Order: ${orderId}`) + ') Tj ET');
  lines.push('BT /F1 10 Tf 50 715 Td (' + escapePdfString(`Metode: ${method}`) + ') Tj ET');
  const paidLabel = paidAt ? `Waktu bayar: ${paidAt.toISOString()}` : 'Waktu bayar: -';
  lines.push('BT /F1 10 Tf 50 700 Td (' + escapePdfString(paidLabel) + ') Tj ET');

  lines.push('BT /F1 12 Tf 50 670 Td (Dari UMKM) Tj ET');
  lines.push('BT /F1 10 Tf 50 655 Td (' + escapePdfString(umkmName) + ') Tj ET');
  lines.push('BT /F1 10 Tf 50 640 Td (' + escapePdfString(umkmAddress) + ') Tj ET');

  lines.push('BT /F1 12 Tf 50 600 Td (Untuk Pemesan) Tj ET');
  lines.push('BT /F1 10 Tf 50 585 Td (' + escapePdfString(customerName) + ') Tj ET');
  lines.push('BT /F1 10 Tf 50 570 Td (' + escapePdfString(customerAddress) + ') Tj ET');

  let y = 530;
  lines.push('BT /F1 12 Tf 50 ' + y + ' Td (Rincian) Tj ET');
  y -= 20;
  for (const item of items) {
    lines.push('BT /F1 10 Tf 50 ' + y + ' Td (' + escapePdfString(item.label) + ') Tj ET');
    lines.push('BT /F1 10 Tf 450 ' + y + ' Td (' + escapePdfString(item.amount.toLocaleString('id-ID')) + ') Tj ET');
    y -= 20;
  }
  lines.push('BT /F1 12 Tf 50 ' + (y - 10) + ' Td (TOTAL) Tj ET');
  lines.push('BT /F1 12 Tf 450 ' + (y - 10) + ' Td (' + escapePdfString(amount.toLocaleString('id-ID')) + ') Tj ET');

  const content = lines.join('\n');
  const obj1 = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`;
  const obj2 = `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj`;
  const obj3 = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj`;
  const obj4 = `4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj`;
  const obj5 = `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`;

  const objects = [obj1, obj2, obj3, obj4, obj5];
  let offset = '%PDF-1.4\n'.length;
  const xrefOffsets: Array<number> = [0];
  for (const obj of objects) {
    xrefOffsets.push(offset);
    offset += obj.length + 1;
  }

  const xrefLines: Array<string> = [];
  xrefLines.push(`xref\n0 ${objects.length + 1}`);
  xrefLines.push(`0000000000 65535 f `);
  for (let i = 0; i < objects.length; i++) {
    const off = String(xrefOffsets[i + 1]).padStart(10, '0');
    xrefLines.push(`${off} 00000 n `);
  }
  xrefLines.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>`);
  xrefLines.push(`startxref\n${offset}`);
  xrefLines.push(`%%EOF`);

  const pdf = '%PDF-1.4\n' + objects.join('\n') + '\n' + xrefLines.join('\n');
  return Buffer.from(pdf, 'utf8');
}

// ---- Buat PDF nota dan simpan ke storage privat ----
export async function generateInvoicePdf({
  invoiceId,
  invoiceNo,
  issuedAt,
  orderId,
  method,
  amount,
  paidAt,
  customerName,
  customerAddress,
  items,
}: {
  invoiceId: string;
  invoiceNo: string;
  issuedAt: Date;
  orderId: string;
  method: string;
  amount: number;
  paidAt?: Date | null;
  customerName: string;
  customerAddress: string;
  items: Array<{ label: string; amount: number }>;
}): Promise<{ pdfPath: string; buffer: Buffer }> {
  const buffer = buildInvoicePdf({
    invoiceNo,
    issuedAt: issuedAt.toISOString(),
    umkmName: 'Dapur Lokala Pusat',
    umkmAddress: 'Jl. Contoh No. 123, Jakarta Pusat',
    customerName,
    customerAddress,
    orderId,
    method,
    amount,
    paidAt,
    items,
  });
  const pdfPath = join(INVOICE_DIR, `${invoiceId}.pdf`);
  writeFileSync(pdfPath, buffer);
  return { pdfPath, buffer };
}

// ---- Signed URL berumur pendek dengan HMAC ----
export function makeSignedUrl(invoiceId: string): { url: string; token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + SIGNED_URL_TTL_MS);
  const payload = `${invoiceId}:${expiresAt.getTime()}`;
  const token = createHmac('sha256', SIGNED_URL_SECRET).update(payload).digest('hex');
  const url = `/api/v1/invoices/${invoiceId}/download?token=${token}&exp=${expiresAt.getTime()}`;
  return { url, token, expiresAt };
}

export function validateSignedUrl({
  invoiceId,
  token,
  exp,
}: {
  invoiceId: string;
  token: string;
  exp: string;
}): boolean {
  const expiresAt = Number(exp);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0 || Date.now() > expiresAt) return false;
  const payload = `${invoiceId}:${expiresAt}`;
  const expected = createHmac('sha256', SIGNED_URL_SECRET).update(payload).digest('hex');
  const tokenBuf = Buffer.from(token, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (tokenBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(tokenBuf, expectedBuf);
}

// ---- Ambil file PDF dari storage ----
export function getInvoicePdfBuffer(invoiceId: string): Buffer | null {
  const pdfPath = join(INVOICE_DIR, `${invoiceId}.pdf`);
  if (!existsSync(pdfPath)) return null;
  return readFileSync(pdfPath);
}