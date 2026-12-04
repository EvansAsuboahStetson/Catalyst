import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const gitHash = /^[a-f0-9]{40}$/;
const sha256 = /^[a-f0-9]{64}$/;
const imageDigest = /^sha256:[a-f0-9]{64}$/;

export function verifyRelease({ manifestBytes, evidence, approval, expectedOwner, trustedTree }) {
  const manifest = JSON.parse(manifestBytes);
  const checksum = createHash('sha256').update(manifestBytes).digest('hex');
  if (manifest.version !== 1 || !gitHash.test(manifest.sourceCommit) || !gitHash.test(manifest.sourceTree)) {
    throw new Error('Invalid source metadata');
  }
  if (manifest.sourceTree !== trustedTree) throw new Error('Source tree differs from the reviewed commit');
  if (!manifest.imageRepository || !imageDigest.test(manifest.imageDigest) || !manifest.migrationRevision
      || !sha256.test(manifest.sbomSha256) || !sha256.test(manifest.provenanceSha256) || !manifest.buildRun) {
    throw new Error('Incomplete build evidence');
  }
  if (evidence?.manifestSha256 !== checksum || evidence.checks !== 'passed'
      || evidence.sourceCommit !== manifest.sourceCommit || evidence.migrationRevision !== manifest.migrationRevision) {
    throw new Error('Missing or mismatched staging evidence');
  }
  const verifiedAt = Date.parse(evidence.verifiedAt);
  if (!Number.isFinite(verifiedAt)) throw new Error('Missing staging verification time');
  for (const service of [evidence.web, evidence.worker]) {
    if (!service?.deployId || service.status !== 'live' || service.imageRepository !== manifest.imageRepository
        || service.imageDigest !== manifest.imageDigest) {
      throw new Error('Staged service digest or deployment differs from the manifest');
    }
  }
  if (evidence.web.deployId === evidence.worker.deployId) throw new Error('Expected two staging deploy records');
  const approvedAt = Date.parse(approval?.approvedAt);
  if (!expectedOwner || approval?.owner !== expectedOwner || approval?.manifestSha256 !== checksum
      || !Number.isFinite(approvedAt) || approvedAt < verifiedAt) {
    throw new Error('Missing owner approval for this staged manifest');
  }
  return { sourceCommit: manifest.sourceCommit, imageDigest: manifest.imageDigest, manifestSha256: checksum };
}

function main() {
  const { values } = parseArgs({
    options: {
      manifest: { type: 'string' },
      evidence: { type: 'string' },
      approval: { type: 'string' },
    },
  });
  const manifestPath = values.manifest ?? process.env.CATALYST_RELEASE_MANIFEST;
  const evidencePath = values.evidence ?? process.env.CATALYST_STAGING_EVIDENCE;
  const approvalPath = values.approval ?? process.env.CATALYST_RELEASE_APPROVAL;
  if (!manifestPath || !evidencePath || !approvalPath) throw new Error('Supply a manifest, staging evidence, and owner approval');
  const manifestBytes = readFileSync(manifestPath, 'utf8');
  const { sourceCommit } = JSON.parse(manifestBytes);
  if (!gitHash.test(sourceCommit)) throw new Error('Invalid source commit');
  execFileSync('git', ['merge-base', '--is-ancestor', sourceCommit, 'refs/remotes/origin/staging'], { stdio: 'ignore' });
  const trustedTree = execFileSync('git', ['rev-parse', sourceCommit + '^{tree}'], { encoding: 'utf8' }).trim();
  const verified = verifyRelease({
    manifestBytes,
    evidence: JSON.parse(readFileSync(evidencePath, 'utf8')),
    approval: JSON.parse(readFileSync(approvalPath, 'utf8')),
    expectedOwner: process.env.CATALYST_RELEASE_OWNER,
    trustedTree,
  });
  console.log(JSON.stringify(verified));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Release verification failed');
    process.exitCode = 1;
  }
}
