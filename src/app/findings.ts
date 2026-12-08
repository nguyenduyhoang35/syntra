import { FINDINGS_BASELINE_PATH, parseFindingsBaseline, serializeFindingsBaseline } from '../core/findings';
import { APPROVAL_NAMESPACE, approvalFileName, canonicalPayload, reasonProblem, serializeApproval, type ApprovalPayload } from '../core/maintainability';
import { analyzeFindings, FINDINGS_BASE_ENV, FINDINGS_GATE_ID, findingsGrowthCheck, refreshedBaseline, type FindingsAnalysis, type FindingsOptions } from '../quality/findings-gate';
import { readProjectFile, writeProjectFile } from '../shared/project-fs';
import { signWithSshKey } from '../shared/ssh-signature';
import { readGateConfig } from './gates';

export { describeFindingChanges, describeFindingsGrowth, findingsSummary, type FindingsAnalysis } from '../quality/findings-gate';

export type FindingsBaselineChange =
  | { state: 'written'; path: string; before: number; after: number; added: number; removed: number }
  | { state: 'signed'; path: string; payload: ApprovalPayload }
  | { state: 'refused'; reason: string };

/** The SARIF path gates.json names for gate.findings, if any. */
function configuredArtifact(root: string): string | undefined {
  return readGateConfig(root).gates?.[FINDINGS_GATE_ID]?.artifact;
}

/** The base for a report: the option, else gates.json, else SYNTRA_FINDINGS_BASE. */
function configuredBase(root: string): string | undefined {
  return readGateConfig(root).gates?.[FINDINGS_GATE_ID]?.base ?? process.env[FINDINGS_BASE_ENV];
}

/** The current findings against the baseline and, given a base revision, the baseline growth. */
export function findingsReport(root: string, options: Omit<FindingsOptions, 'artifact'> = {}): FindingsAnalysis {
  const artifact = configuredArtifact(root);
  const base = options.base ?? configuredBase(root);
  return analyzeFindings(root, { ...options, ...(artifact ? { artifact } : {}), ...(base ? { base } : {}) });
}

/**
 * Rewrites the baseline to accept exactly the current findings: fixed ones are dropped, current ones
 * kept or added. Against a base revision, anything added is growth that needs a signed approval.
 */
export function writeFindingsBaseline(root: string): FindingsBaselineChange {
  const refreshed = refreshedBaseline(root, configuredArtifact(root));
  if (!refreshed.ok) return { state: 'refused', reason: refreshed.reason };
  writeProjectFile(root, FINDINGS_BASELINE_PATH, serializeFindingsBaseline(refreshed.entries), 'findings', { createParents: true });
  return { state: 'written', path: FINDINGS_BASELINE_PATH, before: refreshed.before, after: refreshed.entries.length, added: refreshed.added, removed: refreshed.removed };
}

const PRINCIPAL = /^[A-Za-z0-9_.@+-]+$/;

export interface FindingsApprovalRequest {
  base: string;
  /** The principal the signing key is listed under in the allowed signers. */
  by: string;
  reason: string;
  /** The SSH key to sign with: a private key file, or a public key whose private half is in ssh-agent. */
  key: string;
  repository?: string;
  now?: Date;
}

function requestProblem(request: FindingsApprovalRequest): string | null {
  const problem = reasonProblem(request.reason);
  if (problem) return `approving needs --reason: ${problem}`;
  if (!PRINCIPAL.test(request.by.trim())) return 'approving needs --by: the principal your key is listed under in .syntra/allowed_signers';
  if (!request.key.trim()) return 'approving needs --key: the SSH key you sign with (ssh-keygen asks for its passphrase or touch)';
  return null;
}

/**
 * Signs a person's approval of the exact findings-baseline growth of the committed `HEAD` against `base`,
 * and writes it under .syntra/approvals/, like `foundation maintainability --approve`. The signature counts
 * only for a key the base revision (or, for the first adoption, the trust root) lists. Commit the file alone.
 */
export function approveFindingsGrowth(root: string, request: FindingsApprovalRequest): FindingsBaselineChange {
  const problem = requestProblem(request);
  if (problem) return { state: 'refused', reason: problem };
  const baseline = parseFindingsBaseline(readProjectFile(root, FINDINGS_BASELINE_PATH)?.toString('utf8') ?? null);
  if (!baseline.ok) return { state: 'refused', reason: baseline.error };
  const checked = findingsGrowthCheck(root, baseline.entries, { base: request.base, ...(request.repository ? { repository: request.repository } : {}) });
  if (!checked.ok) return { state: 'refused', reason: checked.reason };
  const growth = checked.check;
  if (!growth.growth.length) return { state: 'refused', reason: `nothing to approve: no findings baseline growth against ${request.base}` };
  if (growth.verdict.approved) return { state: 'refused', reason: 'this growth is already approved' };
  if (!growth.candidate) return { state: 'refused', reason: 'commit the changes first: an approval names the commit you reviewed, and the working tree differs from it' };
  if (!growth.repository) return { state: 'refused', reason: 'the repository identity is unknown: pass --repository host/owner/name' };
  const payload: ApprovalPayload = { version: 1, kind: growth.kind, repository: growth.repository, base: growth.commit, candidate: growth.candidate, growth: growth.digest, items: growth.growth.length, by: request.by.trim(), at: (request.now ?? new Date()).toISOString(), reason: request.reason.trim() };
  const signed = signWithSshKey({ keyPath: request.key, namespace: APPROVAL_NAMESPACE, text: canonicalPayload(payload) });
  if (!signed.ok) return { state: 'refused', reason: signed.reason };
  const path = approvalFileName(payload);
  writeProjectFile(root, path, serializeApproval(payload, signed.signature), 'findings', { createParents: true });
  return { state: 'signed', path, payload };
}
