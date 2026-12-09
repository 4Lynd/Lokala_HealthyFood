// Provider rute untuk modul trip. Default dari environment (ROUTES_PROVIDER, mock bila kosong);
// test dapat menggantinya lewat setRoutesProvider.
import { createRoutesProvider, type RoutesProvider } from '../../../lib/routes';

let current: RoutesProvider | null = null;

export function getRoutesProvider(): RoutesProvider {
  if (!current) {
    current = createRoutesProvider();
  }
  return current;
}

/** Ganti provider (khusus test). Kirim null untuk kembali ke default dari environment. */
export function setRoutesProvider(provider: RoutesProvider | null): void {
  current = provider;
}
