const KNOWN_DEFAULT_SECRETS = new Set([
  'invoice-signed-url-secret-change-me',
  'dev-jwt-access-secret-not-for-production',
  'dev-jwt-refresh-secret-not-for-production',
  'dev-invoice-signed-url-secret-not-for-production',
]);

/**
 * Resolve a required cryptographic secret from process.env.
 * In production, fail-fast if missing, shorter than 32 chars, or still a default/CHANGE_ME placeholder.
 * In dev/test, fall back to an explicit non-empty dummy secret when unset.
 */
export function resolveSecret(envName: string, devFallback: string): string {
  const raw = process.env[envName]?.trim() ?? '';

  if (process.env.NODE_ENV === 'production') {
    if (raw.length === 0) {
      throw new Error(`[FATAL] ${envName} wajib diisi saat NODE_ENV=production.`);
    }
    if (raw.length < 32) {
      throw new Error(`[FATAL] ${envName} minimal 32 karakter saat NODE_ENV=production.`);
    }
    if (/change[_-]?me/i.test(raw) || KNOWN_DEFAULT_SECRETS.has(raw) || raw === devFallback) {
      throw new Error(
        `[FATAL] ${envName} tidak boleh memakai nilai default atau CHANGE_ME saat NODE_ENV=production.`,
      );
    }
    return raw;
  }

  return raw.length > 0 ? raw : devFallback;
}
