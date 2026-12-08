import {
  acceptAsDebt,
  APPROVAL_NAMESPACE,
  approvalFileName,
  canonicalPayload,
  MAINTAINABILITY_CONFIG_PATH,
  reasonProblem,
  serializeApproval,
  serializeMaintainabilityConfig,
  tighten,
  type ApprovalPayload,
  type AcceptedFinding,
  type MaintainabilityConfig,
} from '../core/maintainability';
import { analyzeProject, type MaintainabilityAnalysis } from '../quality/maintainability-gate';
import { writeProjectFile } from '../shared/project-fs';
import { signWithSshKey } from '../shared/ssh-signature';

export { describeFindings, describeGrowth, summaryLine, type MaintainabilityAnalysis } from '../quality/maintainability-gate';

type Measured = Extract<MaintainabilityAnalysis, { state: 'measured' }>;

export type BaselineChange =
  | { state: 'written'; path: string; before: number; after: number; analysis: Measured }
  | { state: 'signed'; path: string; payload: ApprovalPayload }
  | { state: 'refused'; reason: string };

/** Measures the project against its accepted findings and, given a base revision, its baseline growth. */
export const maintainabilityReport = (root: string, options: { base?: string } = {}): MaintainabilityAnalysis => analyzeProject(root, options);

function writeConfig(root: string, config: MaintainabilityConfig): string {
  writeProjectFile(root, MAINTAINABILITY_CONFIG_PATH, serializeMaintainabilityConfig(config), 'maintainability', { createParents: true });
  return MAINTAINABILITY_CONFIG_PATH;
}

/** Measures the project and writes the accepted list that `change` derives from the findings. */
function rewriteAccepted(root: string, change: (analysis: Measured) => AcceptedFinding[]): BaselineChange {
  const analysis = analyzeProject(root);
  if (analysis.state === 'not-measured') return { state: 'refused', reason: analysis.reason };
  const before = analysis.config.accepted;
  const after = change(analysis);
  return { state: 'written', path: writeConfig(root, { ...analysis.config, accepted: after }), before: before.length, after: after.length, analysis };
}

/** Drops resolved entries and lowers improved values in the accepted list; never adds or raises one. */
export const tightenBaseline = (root: string): BaselineChange => rewriteAccepted(root, ({ ratchet, config }) => tighten(ratchet.findings, config.accepted));

/**
 * Records every new or worsened finding as debt, with the person's reason (and a register id). Used to
 * adopt the gate on existing code, or when a person decides to take on a specific debt. Against a base
 * revision this is growth: it passes the gate only once someone approves it (approveGrowth).
 */
export function acceptBaseline(root: string, decision: { reason: string; ref?: string }): BaselineChange {
  const problem = reasonProblem(decision.reason);
  if (problem) return { state: 'refused', reason: `accepting debt needs --reason: why it is accepted and when it will be paid (${problem})` };
  return rewriteAccepted(root, ({ ratchet, config }) => acceptAsDebt(ratchet.findings, config.accepted, decision));
}

const PRINCIPAL = /^[A-Za-z0-9_.@+-]+$/;

export interface ApprovalRequest {
  base: string;
  /** The principal the signing key is listed under in the allowed signers. */
  by: string;
  reason: string;
  /** The SSH key to sign with: a private key file, or a public key whose private half is in ssh-agent. */
  key: string;
  repository?: string;
  now?: Date;
}

/** The checks before anything is measured or signed; null when the request can go ahead. */
function requestProblem(request: ApprovalRequest): string | null {
  const problem = reasonProblem(request.reason);
  if (problem) return `approving needs --reason: ${problem}`;
  if (!PRINCIPAL.test(request.by.trim())) return 'approving needs --by: the principal your key is listed under in .syntra/allowed_signers';
  if (!request.key.trim()) return 'approving needs --key: the SSH key you sign with (ssh-keygen asks for its passphrase or touch)';
  return null;
}

/**
 * Signs a person's approval of the exact baseline growth of the committed `HEAD` against `base`, and
 * writes it under .syntra/approvals/. The signature, not the name, is what the gate checks: it counts only
 * for a key the base revision (or, for the first adoption, the trust root) lists. Commit the file alone.
 */
export function approveGrowth(root: string, request: ApprovalRequest): BaselineChange {
  const problem = requestProblem(request);
  if (problem) return { state: 'refused', reason: problem };
  const analysis = analyzeProject(root, { base: request.base, ...(request.repository ? { repository: request.repository } : {}) });
  if (analysis.state === 'not-measured') return { state: 'refused', reason: analysis.reason };
  const growth = analysis.growth!;
  if (!growth.growth.length) return { state: 'refused', reason: `nothing to approve: no baseline growth against ${request.base}` };
  if (growth.verdict.approved) return { state: 'refused', reason: 'this growth is already approved' };
  if (!growth.candidate) return { state: 'refused', reason: 'commit the changes first: an approval names the commit you reviewed, and the working tree differs from it' };
  if (!growth.repository) return { state: 'refused', reason: 'the repository identity is unknown: pass --repository host/owner/name' };
  const payload: ApprovalPayload = { version: 1, kind: growth.kind, repository: growth.repository, base: growth.commit, candidate: growth.candidate, growth: growth.digest, items: growth.growth.length, by: request.by.trim(), at: (request.now ?? new Date()).toISOString(), reason: request.reason.trim() };
  const signed = signWithSshKey({ keyPath: request.key, namespace: APPROVAL_NAMESPACE, text: canonicalPayload(payload) });
  if (!signed.ok) return { state: 'refused', reason: signed.reason };
  const path = approvalFileName(payload);
  writeProjectFile(root, path, serializeApproval(payload, signed.signature), 'maintainability', { createParents: true });
  return { state: 'signed', path, payload };
}
