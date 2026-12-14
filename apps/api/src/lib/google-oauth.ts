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

const realVerifier = new RealGoogleOAuthVerifier();

export function getGoogleOAuthVerifier(): GoogleOAuthVerifier {
  return realVerifier;
}
