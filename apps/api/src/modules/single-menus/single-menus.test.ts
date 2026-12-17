import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { hashPassword } from '../../lib/auth';
import { deleteMenuPhoto } from '../../lib/menu-photo-storage';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'single-menu-test-admin@example.com';
const USER_EMAIL = 'single-menu-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

// Minimal 1x1 PNG valid (magic bytes + IHDR + IDAT + IEND)
const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const createdMenuIds: string[] = [];
const uploadedPhotos: string[] = [];

async function jsonReq(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, body: data };
}

describe('Single Menus & Menu Photos API', () => {
  let adminToken = '';
  let userToken = '';

  beforeAll(async () => {
    const mod = await import('../../index');
    app = mod.app;

    for (const email of [ADMIN_EMAIL, USER_EMAIL]) {
      await db.refreshToken.deleteMany({ where: { user: { email } } });
      await db.auditLog.deleteMany({ where: { user: { email } } });
      await db.user.deleteMany({ where: { email } });
    }

    const pw = await hashPassword(TEST_PASSWORD);
    await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash: pw, role: 'ADMIN', isActive: true },
    });
    await db.user.create({
      data: { email: USER_EMAIL, passwordHash: pw, role: 'USER', isActive: true },
    });

    const resAdmin = await jsonReq('POST', '/api/v1/login', {
      email: ADMIN_EMAIL,
      password: TEST_PASSWORD,
    });
    adminToken = (resAdmin.body as { accessToken: string }).accessToken;

    const resUser = await jsonReq('POST', '/api/v1/login', {
      email: USER_EMAIL,
      password: TEST_PASSWORD,
    });
    userToken = (resUser.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    if (createdMenuIds.length > 0) {
      await db.singleMenu.deleteMany({ where: { id: { in: createdMenuIds } } });
    }
    for (const photo of uploadedPhotos) {
      await deleteMenuPhoto(photo);
    }
    for (const email of [ADMIN_EMAIL, USER_EMAIL]) {
      await db.refreshToken.deleteMany({ where: { user: { email } } });
      await db.auditLog.deleteMany({ where: { user: { email } } });
      await db.user.deleteMany({ where: { email } });
    }
    await db.$disconnect();
  });

  it('menolak akses USER ke endpoint admin/menus (403)', async () => {
    const res = await jsonReq('GET', '/api/v1/admin/menus', undefined, userToken);
    expect(res.status).toBe(403);
  });

  it('ADMIN dapat membuat, mengedit, upload foto, dan mempublikasikan SingleMenu', async () => {
    const created = await jsonReq(
      'POST',
      '/api/v1/admin/menus',
      {
        name: 'Ayam Bakar Sambal Matah',
        description: 'Ayam bakar kampung dengan sambal matah segar',
        price: 38000,
        isPublished: false,
      },
      adminToken,
    );
    expect(created.status).toBe(201);
    const menu = created.body as { id: string; name: string; price: number; isPublished: boolean };
    createdMenuIds.push(menu.id);
    expect(menu.name).toBe('Ayam Bakar Sambal Matah');
    expect(menu.price).toBe(38000);
    expect(menu.isPublished).toBe(false);

    // Belum dipublish: tidak muncul di GET /api/v1/menus
    const userListDraft = await jsonReq('GET', '/api/v1/menus', undefined, userToken);
    expect(userListDraft.status).toBe(200);
    expect((userListDraft.body as Array<{ id: string }>).some((m) => m.id === menu.id)).toBe(false);

    // Upload file non-gambar ditolak 400
    const badForm = new FormData();
    badForm.append('photo', new File(['bukan gambar'], 'test.txt', { type: 'text/plain' }));
    const badUpload = await app.fetch(
      new Request(`http://localhost/api/v1/admin/menus/${menu.id}/photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: badForm,
      }),
    );
    expect(badUpload.status).toBe(400);

    // Upload PNG valid
    const goodForm = new FormData();
    goodForm.append('photo', new File([VALID_PNG_BYTES], 'menu.png', { type: 'image/png' }));
    const goodUpload = await app.fetch(
      new Request(`http://localhost/api/v1/admin/menus/${menu.id}/photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: goodForm,
      }),
    );
    expect(goodUpload.status).toBe(200);
    const uploadedMenu = (await goodUpload.json()) as { imagePath: string | null };
    expect(uploadedMenu.imagePath).toBeTruthy();
    if (uploadedMenu.imagePath) uploadedPhotos.push(uploadedMenu.imagePath);

    // Ambil foto lewat GET /api/v1/menu-photos/:filename
    const photoRes = await app.fetch(
      new Request(`http://localhost/api/v1/menu-photos/${uploadedMenu.imagePath}`),
    );
    expect(photoRes.status).toBe(200);
    expect(photoRes.headers.get('Content-Type')).toBe('image/png');

    // Publish menu
    const published = await jsonReq(
      'PATCH',
      `/api/v1/admin/menus/${menu.id}`,
      { isPublished: true },
      adminToken,
    );
    expect(published.status).toBe(200);

    const userListPub = await jsonReq('GET', '/api/v1/menus', undefined, userToken);
    expect(userListPub.status).toBe(200);
    expect((userListPub.body as Array<{ id: string }>).some((m) => m.id === menu.id)).toBe(true);

    // Endpoint publik tanpa token juga mengembalikan menu yang sudah dipublikasikan
    const publicListRes = await app.fetch(new Request('http://localhost/api/v1/public/menus'));
    expect(publicListRes.status).toBe(200);
    const publicMenus = (await publicListRes.json()) as Array<{ id: string }>;
    expect(publicMenus.some((m) => m.id === menu.id)).toBe(true);

    const userDetail = await jsonReq('GET', `/api/v1/menus/${menu.id}`, undefined, userToken);
    expect(userDetail.status).toBe(200);
  });
});
