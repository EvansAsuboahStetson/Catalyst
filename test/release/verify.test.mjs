import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { verifyRelease } from '../../scripts/verify-release.mjs';

function fixture() {
  const manifest = {
    version: 1,
    sourceCommit: 'a'.repeat(40),
    sourceTree: 'b'.repeat(40),
    imageRepository: 'ghcr.io/example/catalyst',
    imageDigest: 'sha256:' + 'c'.repeat(64),
    migrationRevision: '20261125000000_foundation_heartbeat',
    sbomSha256: 'd'.repeat(64),
    provenanceSha256: 'e'.repeat(64),
    buildRun: 'fixture-run',
  };
  const manifestBytes = JSON.stringify(manifest);
  const manifestSha256 = createHash('sha256').update(manifestBytes).digest('hex');
  const service = { status: 'live', imageRepository: manifest.imageRepository, imageDigest: manifest.imageDigest };
  return {
    manifestBytes,
    trustedTree: manifest.sourceTree,
    expectedOwner: 'founder-identity',
    evidence: {
      manifestSha256, checks: 'passed', sourceCommit: manifest.sourceCommit,
      migrationRevision: manifest.migrationRevision, verifiedAt: '2026-11-25T17:00:00Z',
      web: { ...service, deployId: 'web-fixture' },
      worker: { ...service, deployId: 'worker-fixture' },
    },
    approval: { manifestSha256, owner: 'founder-identity', approvedAt: '2026-11-25T17:01:00Z' },
  };
}

test('verifies a complete staged manifest with exact owner approval', () => {
  const input = fixture();
  assert.equal(verifyRelease(input).imageDigest, input.evidence.web.imageDigest);
});

test('rejects a changed source tree, missing evidence, or different staged digest', () => {
  const input = fixture();
  assert.throws(() => verifyRelease({ ...input, trustedTree: 'f'.repeat(40) }), /Source tree/);
  assert.throws(() => verifyRelease({ ...input, evidence: undefined }), /staging evidence/);
  input.evidence.worker.imageDigest = 'sha256:' + 'f'.repeat(64);
  assert.throws(() => verifyRelease(input), /Staged service digest/);
});

test('rejects absent or stale owner approval and changes to the approved manifest bytes', () => {
  const input = fixture();
  assert.throws(() => verifyRelease({ ...input, approval: undefined }), /owner approval/);
  assert.throws(() => verifyRelease({ ...input, approval: { ...input.approval, approvedAt: '2026-11-25T16:59:59Z' } }), /owner approval/);
  assert.throws(() => verifyRelease({ ...input, manifestBytes: input.manifestBytes + '\n' }), /staging evidence/);
});
