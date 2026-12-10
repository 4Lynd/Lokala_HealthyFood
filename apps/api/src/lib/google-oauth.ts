import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

export interface GoogleOAuthVerifier {
  verifyIdToken(idToken: string): Promise<GoogleIdentity | null>;
}

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getGoogleJwks() {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);
  }
  return cachedJwks;
}

/**
 * Verifier Google ID Token asli via JWKS Google (tanpa dependensi tambahan).
 * Membutuhkan GOOGLE_CLIENT_ID di environment.
 */
export class RealGoogleOAuthVerifier implements GoogleOAuthVerifier {
  async verifyIdToken(idToken: string): Promise<GoogleIdentity | null> {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      return null;
    }

    try {
      const { payload } = await jwtVerify(idToken, getGoogleJwks(), {
        issuer: GOOGLE_ISSUERS,
        audience: clientId,
      });

      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        typeof payload.email !== 'string' ||
        !payload.email
      ) {
        return null;
      }

      return {
        sub: payload.sub,
        email: payload.email.toLowerCase(),
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : null,
      };
    } catch {
      return null;
    }
  }
}

/**
 * Verifier deterministik untuk pengembangan & pengujian tanpa jaringan.
 * Format token: "mock-google:<email>[|<sub>[|<name>[|<verified>]]]"
 */
export class MockGoogleOAuthVerifier implements GoogleOAuthVerifier {
  async verifyIdToken(idToken: string): Promise<GoogleIdentity | null> {
    if (!idToken.startsWith('mock-google:')) {
      return null;
    }
    const raw = idToken.slice('mock-google:'.length);
    const [emailRaw, subRaw, nameRaw, verifiedRaw] = raw.split('|');
    const email = (emailRaw ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return null;
    }
    const sub = subRaw?.trim() || `mock-sub-${email}`;
    const name = nameRaw !== undefined ? nameRaw.trim() || null : 'Pelanggan Lokala';
    const emailVerified = verifiedRaw === 'false' ? false : true;

    return {
      sub,
      email,
      emailVerified,
      name,
    };
  }
}

const mockVerifier = new MockGoogleOAuthVerifier();
const realVerifier = new RealGoogleOAuthVerifier();

let overrideVerifier: GoogleOAuthVerifier | null = null;

export function getGoogleOAuthVerifier(): GoogleOAuthVerifier {
  if (overrideVerifier) {
    return overrideVerifier;
  }
  return process.env.GOOGLE_OAUTH_PROVIDER === 'google' ? realVerifier : mockVerifier;
}

export function setGoogleOAuthVerifierForTest(verifier: GoogleOAuthVerifier | null): void {
  overrideVerifier = verifier;
}
