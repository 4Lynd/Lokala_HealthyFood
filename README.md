# untuk mengubah passwordhash
pnpm --filter @lokala/api exec tsx --env-file=../../.env -e "
import { PrismaClient } from '@lokala/db';
import { hashPassword } from './src/lib/auth';
async function main() {
  const db = new PrismaClient();
  const passwordHash = await hashPassword('PASSWORD_DUMMY_ANDA');
  await db.user.update({ where: { email: 'admin@lokala.dev' }, data: { passwordHash } });
  await db.\$disconnect();
  console.log('Password admin@lokala.dev diperbarui.');
}
main();
"

# Run
- DB
pnpm --filter @lokala/api dev (berjalan di http://127.0.0.1:3001)

- src
pnpm --filter @lokala/web dev (berjalan di http://localhost:3000)

# Oauth
Authorized JavaScript origins: http://localhost:3000 (tambahkan domain produksi nanti).
Authorized redirect URIs: http://localhost:3000/api/auth/google/callback (dan https://domain-anda.com/api/auth/google/callback untuk produksi).

# Test
pnpm typecheck
pnpm lint
pnpm test

# Mobile
Buka Android Studio → Device Manager → jalankan salah satu emulator Android.
Di terminal VS Code:
bash
cd /Volumes/Workspace/HF/lokala/apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:3001 pnpm start
Tekan a di terminal untuk membuka di emulator (atau npx expo run:android jika ingin langsung build development client lokal di Mac).

# Token
openssl rand -base64 32
