import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { localEnv } from './config.js';

export async function createIdentityFixture() {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = await exportJWK(publicKey);
  const issuer = localEnv.CATALYST_AUTH_ISSUER!;
  const audience = localEnv.CATALYST_AUTH_AUDIENCE!;
  const sign = (options: { subject?: string; expiresIn?: number; issuer?: string; audience?: string } = {}) =>
    new SignJWT({ email_verified: true })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(options.issuer ?? issuer)
      .setAudience(options.audience ?? audience)
      .setSubject(options.subject ?? 'synthetic-tester')
      .setExpirationTime(Math.floor(Date.now() / 1000) + (options.expiresIn ?? 600))
      .sign(privateKey);
  return { jwk, sign, issuer, audience };
}
