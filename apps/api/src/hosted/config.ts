import { isIP } from 'node:net';
import type { RuntimeConfig } from '../../../../packages/config/src/runtime.js';

export type HostedCheckInConfig = {
  mode: 'staging' | 'production';
  secret: Buffer;
  clientSecret: string;
  mfaClaim: string;
  oidcScope: string;
  testerSubjects: ReadonlySet<string>;
  trustedProxyAddresses: string[];
  policyVersion: string;
  policyNotice: string;
};

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('Missing or invalid ' + key);
  }
  return value;
}

function hostedUrl(value: string): URL {
  const url = new URL(value);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (url.protocol !== 'https:' || !hostname.includes('.') || isIP(hostname)
      || /\.(localhost|local|test)$/.test(hostname)) {
    throw new Error('Hosted check-in requires HTTPS hostnames');
  }
  return url;
}

export function readHostedCheckInConfig(
  runtime: RuntimeConfig, env: NodeJS.ProcessEnv = process.env,
): HostedCheckInConfig | undefined {
  const enabled = env.CATALYST_HOSTED_CHECK_IN;
  if (enabled === undefined || enabled === '0') return;
  if (enabled !== '1' || runtime.environment === 'local' || runtime.demo || runtime.localTesterGate) {
    throw new Error('Invalid hosted check-in mode');
  }
  hostedUrl(runtime.origin);
  const issuer = hostedUrl(runtime.auth.issuer);
  const sessionSecret = required(env, 'CATALYST_SESSION_SECRET');
  if (!/^[a-f0-9]{64}$/.test(sessionSecret)) throw new Error('Invalid CATALYST_SESSION_SECRET');
  const clientSecret = required(env, 'CATALYST_OIDC_CLIENT_SECRET');
  if (clientSecret.length < 32 || clientSecret === sessionSecret) throw new Error('Invalid OIDC client secret');
  const mfaClaim = required(env, 'CATALYST_AUTH_MFA_CLAIM');
  if (mfaClaim !== 'amr') {
    const claimUrl = hostedUrl(mfaClaim);
    if (claimUrl.href !== mfaClaim || claimUrl.pathname === '/' || claimUrl.search || claimUrl.hash
        || claimUrl.username || claimUrl.password) {
      throw new Error('Invalid namespaced MFA claim');
    }
  }
  const policyVersion = required(env, 'CATALYST_POLICY_VERSION');
  const policyNotice = required(env, 'CATALYST_POLICY_NOTICE');
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(policyVersion) || policyVersion === 'local-demo-v1'
      || policyNotice.length > 2000) {
    throw new Error('Invalid hosted check-in notice');
  }
  const testerSubjects = new Set<string>();
  if (runtime.environment === 'staging') {
    for (const subject of required(env, 'CATALYST_STAGING_TESTER_SUBJECTS').split(',')) {
      if (!/^[!-~]{1,255}$/.test(subject)) throw new Error('Invalid staging tester subject');
      testerSubjects.add(subject);
    }
  } else if (env.CATALYST_STAGING_TESTER_SUBJECTS !== undefined) {
    throw new Error('Staging tester policy is unavailable in production');
  }
  const trustedProxyAddresses = env.CATALYST_TRUSTED_PROXY_ADDRESSES?.split(',').map((address) => address.trim()) ?? [];
  if (trustedProxyAddresses.some((address) => !isIP(address))) {
    throw new Error('Invalid CATALYST_TRUSTED_PROXY_ADDRESSES');
  }
  const needsDescopeClaims = runtime.environment === 'staging'
    && issuer.origin === 'https://api.descope.com' && mfaClaim !== 'amr';
  return {
    mode: runtime.environment, secret: Buffer.from(sessionSecret, 'hex'), clientSecret, mfaClaim,
    oidcScope: needsDescopeClaims ? 'openid descope.custom_claims' : 'openid',
    testerSubjects, trustedProxyAddresses, policyVersion, policyNotice,
  };
}
