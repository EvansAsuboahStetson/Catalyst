import { expect, it } from 'vitest';
import { createLocalTesterCheck } from '../../apps/api/src/identity.js';
import { readRuntimeConfig } from '../../packages/config/src/runtime.js';
import { createIdentityFixture } from '../helpers/identity.js';
import { localEnv } from '../helpers/config.js';

it('admits only an unexpired allowlisted subject from the configured issuer and client', async () => {
  const fixture = await createIdentityFixture();
  const env = {
    ...localEnv,
    CATALYST_LOCAL_TESTER_GATE: '1',
    CATALYST_TESTER_PUBLIC_JWK: JSON.stringify(fixture.jwk),
    CATALYST_TESTER_SUBJECTS: 'synthetic-tester',
  };
  const check = await createLocalTesterCheck(readRuntimeConfig(env), env);
  const token = await fixture.sign();
  expect(await check('catalyst_tester=' + token)).toBe(true);
  expect(await check('catalyst_tester=' + token + '; catalyst_tester=' + token)).toBe(false);
  expect(await check()).toBe(false);
  for (const options of [
    { subject: 'unapproved' }, { issuer: 'https://else.catalyst.test/' },
    { audience: 'foreign-client' }, { expiresIn: -30 },
  ]) {
    expect(await check('catalyst_tester=' + await fixture.sign(options))).toBe(false);
  }
});
