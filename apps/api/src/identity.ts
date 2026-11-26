import { importJWK, jwtVerify, type JWK } from 'jose';
import type { RuntimeConfig } from '../../../packages/config/src/runtime.js';
import { cookieValue } from './cookies.js';

export async function verifyIdentity(
  token: string,
  key: Awaited<ReturnType<typeof importJWK>>,
  trust: RuntimeConfig['auth'],
): Promise<{ issuer: string; subject: string }> {
  const { payload } = await jwtVerify(token, key, {
    issuer: trust.issuer,
    audience: trust.audience,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'sub'],
  });
  if (!payload.sub) throw new Error('Missing verified subject');
  return { issuer: trust.issuer, subject: payload.sub };
}

export async function createLocalTesterCheck(config: RuntimeConfig, env = process.env) {
  if (config.environment !== 'local') throw new Error('Tester fixtures require local mode');
  if (!config.localTesterGate) return async () => true;
  const raw = env.CATALYST_TESTER_PUBLIC_JWK;
  const subjects = new Set(env.CATALYST_TESTER_SUBJECTS?.split(',').map((item) => item.trim()).filter(Boolean));
  if (!raw || subjects.size === 0) throw new Error('Incomplete tester fixture configuration');
  const jwk: JWK = JSON.parse(raw);
  if (jwk.kty !== 'RSA' || jwk.d) throw new Error('Expected a public RSA fixture key');
  const key = await importJWK(jwk, 'RS256');

  return async (cookie?: string): Promise<boolean> => {
    const token = cookieValue(cookie, 'catalyst_tester');
    if (!token || !/^[\w.-]+$/.test(token)) return false;
    try {
      const identity = await verifyIdentity(token, key, config.auth);
      return subjects.has(identity.subject);
    } catch {
      return false;
    }
  };
}
