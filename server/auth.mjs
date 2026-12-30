// Verifies the signed-in user's JWT (minted by the Gen 3 auth service).
import { createRemoteJWKSet, jwtVerify } from 'jose';

let jwks;

/** Returns the user id (`sub`) of a valid bearer token, or null. */
export async function verifyUser(authorizationHeader, backendUrl) {
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader ?? '');
  if (!match) return null;
  const token = match[1].trim();
  jwks ??= createRemoteJWKSet(new URL('/auth/jwks', backendUrl));
  try {
    const { payload } = await jwtVerify(token, jwks);
    return typeof payload.sub === 'string' && payload.sub ? { userId: payload.sub, token } : null;
  } catch {
    return null;
  }
}
