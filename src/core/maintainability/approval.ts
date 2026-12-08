import { createHash } from 'node:crypto';
import { reasonProblem } from './config';

/**
 * Signed approvals of baseline growth (docs/engineering/quality-gates.md#baseline-protection).
 *
 * An approval is a file under `.syntra/approvals/` holding a payload and an SSH signature over it. It counts
 * only when the signature verifies against a trust root the candidate cannot change: the base revision's
 * `.syntra/allowed_signers`, or, when the base has none (the first adoption), keys supplied from outside the
 * repository (`--trust-root`, in CI the repository owner's signing keys published on GitHub). The payload
 * binds the repository, the base commit, the reviewed candidate commit and the exact growth digest.
 */
export const APPROVALS_DIR = '.syntra/approvals/';
export const ALLOWED_SIGNERS_PATH = '.syntra/allowed_signers';
export const APPROVAL_NAMESPACE = 'syntra-maintainability-approval';

/** `bootstrap`: the base has no allowed signers. `change`: it has, and the signer must be one of them. */
export type ApprovalKind = 'bootstrap' | 'change';

export interface ApprovalPayload {
  version: 1;
  kind: ApprovalKind;
  /** `host/owner/name`, e.g. `github.com/acme/app`. */
  repository: string;
  /** Full commit ids. `candidate` is the commit the person reviewed. */
  base: string;
  candidate: string;
  /** `sha256:<hex>` of the growth lines. */
  growth: string;
  items: number;
  /** The principal the signature is checked against in the allowed signers. */
  by: string;
  at: string;
  reason: string;
}

export interface SignedApproval {
  path: string;
  payload: ApprovalPayload;
  signature: string;
}

const COMMIT = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const SHA256 = /^sha256:[0-9a-f]{64}$/;
const REPOSITORY = /^[a-z0-9.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PRINCIPAL = /^[A-Za-z0-9_.@+-]+$/;

/** The exact bytes that are signed: the payload's fields in a fixed order, one JSON line. */
export function canonicalPayload(payload: ApprovalPayload): string {
  const { version, kind, repository, base, candidate, growth, items, by, at, reason } = payload;
  return `${JSON.stringify({ version, kind, repository, base, candidate, growth, items, by, at, reason })}\n`;
}

export const approvalFileName = (payload: Pick<ApprovalPayload, 'growth' | 'candidate' | 'by'>): string => `${APPROVALS_DIR}${payload.growth.slice('sha256:'.length, 'sha256:'.length + 16)}-${payload.candidate.slice(0, 12)}-${payload.by}.json`;

export const serializeApproval = (payload: ApprovalPayload, signature: string): string => `${JSON.stringify({ payload: JSON.parse(canonicalPayload(payload)) as ApprovalPayload, signature }, null, 2)}\n`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

/** Each payload field with its check and the message when it fails. */
const PAYLOAD_CHECKS: ReadonlyArray<[keyof ApprovalPayload, (value: unknown) => boolean, string]> = [
  ['version', (value) => value === 1, 'version must be 1'],
  ['kind', (value) => value === 'bootstrap' || value === 'change', 'kind must be bootstrap or change'],
  ['repository', (value) => isString(value) && REPOSITORY.test(value), 'repository must be host/owner/name'],
  ['base', (value) => isString(value) && COMMIT.test(value), 'base must be a full commit id'],
  ['candidate', (value) => isString(value) && COMMIT.test(value), 'candidate must be a full commit id'],
  ['growth', (value) => isString(value) && SHA256.test(value), 'growth must be sha256:<64 hex>'],
  ['items', (value) => Number.isInteger(value) && (value as number) > 0, 'items must be a positive integer'],
  ['by', (value) => isString(value) && PRINCIPAL.test(value), 'by must be a signer principal'],
  ['at', (value) => isString(value) && !Number.isNaN(Date.parse(value)), 'at must be a date'],
];

function payloadProblems(value: Record<string, unknown>): string[] {
  const problems = PAYLOAD_CHECKS.filter(([field, check]) => !check(value[field])).map(([, , message]) => message);
  const reason = reasonProblem(isString(value.reason) ? value.reason : undefined);
  return reason ? [...problems, reason] : problems;
}

const isValidPayload = (value: Record<string, unknown>): value is Record<string, unknown> & ApprovalPayload => payloadProblems(value).length === 0;

/** Reads one approval file. A malformed file is an error, never skipped, so it cannot hide a bad approval. */
export function parseApproval(path: string, text: string): { ok: true; approval: SignedApproval } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `${path} is not valid JSON: ${(error as Error).message}` };
  }
  if (!isRecord(raw) || !isRecord(raw.payload) || typeof raw.signature !== 'string') return { ok: false, error: `${path} must hold { payload, signature }` };
  const { payload } = raw;
  if (!isValidPayload(payload)) return { ok: false, error: `${path}: ${payloadProblems(payload).join('; ')}` };
  return { ok: true, approval: { path, payload, signature: raw.signature } };
}

export interface SignerEntry {
  principals: string[];
  key: string;
  /** `SHA256:<base64>`, as `ssh-keygen -l` prints it. */
  fingerprint: string;
}

const KEY_TYPE = /^(ssh-|ecdsa-|sk-)/;

/** Entries of an OpenSSH allowed-signers file: `principals [options] keytype base64 [comment]`. */
export function parseAllowedSigners(text: string): SignerEntry[] {
  return text.split('\n').flatMap((line) => {
    const fields = line.trim().split(/\s+/);
    if (!fields[0] || fields[0].startsWith('#')) return [];
    const typeAt = fields.findIndex((field, index) => index > 0 && KEY_TYPE.test(field));
    const blob = typeAt > 0 ? fields[typeAt + 1] : undefined;
    if (!blob) return [];
    const fingerprint = `SHA256:${createHash('sha256').update(Buffer.from(blob, 'base64')).digest('base64').replace(/=+$/, '')}`;
    return [{ principals: fields[0].split(','), key: `${fields[typeAt]!} ${blob}`, fingerprint }];
  });
}

/** Signers the current revision adds: each is growth, since it widens who can approve. */
export function signerGrowth(base: readonly SignerEntry[], current: readonly SignerEntry[]): string[] {
  const known = new Set(base.flatMap((entry) => entry.principals.map((principal) => `${principal} ${entry.fingerprint}`)));
  return current.flatMap((entry) => entry.principals.filter((principal) => !known.has(`${principal} ${entry.fingerprint}`)).map((principal) => `signer added ${principal} ${entry.fingerprint}`));
}

export type GrowthVerdict =
  | { approved: true; approval: SignedApproval | null }
  | { approved: false; reason: string; unverifiable?: boolean };

export interface ApprovalContext {
  growth: readonly string[];
  digest: string;
  /** Null when the repository identity is unknown. */
  repository: string | null;
  base: string;
  /** The commit under check; null when the working tree has changes that no commit holds. */
  candidate: string | null;
  /** The base revision's allowed signers file, or null when it has none. */
  baseSigners: string | null;
  /** Keys trusted from outside the repository, for the bootstrap. */
  trustRoot: string | null;
  /** The current revision's allowed signers file. */
  currentSigners: string | null;
  approvals: readonly SignedApproval[];
}

export interface ApprovalChecks {
  /** The candidate is the approved commit, or the approved commit plus approval files only. */
  covers: (approved: string, candidate: string) => boolean;
  verify: (input: { allowedSigners: string; principal: string; text: string; signature: string }) => { state: 'valid' } | { state: 'invalid' | 'unavailable'; reason: string };
}

function rejection(approval: SignedApproval, context: ApprovalContext, kind: ApprovalKind, checks: ApprovalChecks): string | null {
  const { payload } = approval;
  if (payload.kind !== kind) return `${approval.path}: a ${payload.kind} approval, but this is a ${kind}`;
  if (payload.repository !== context.repository) return `${approval.path}: for repository ${payload.repository}, not ${context.repository ?? 'unknown'}`;
  if (payload.base !== context.base) return `${approval.path}: for base ${payload.base.slice(0, 12)}, not ${context.base.slice(0, 12)}`;
  if (!context.candidate || !checks.covers(payload.candidate, context.candidate)) return `${approval.path}: approves ${payload.candidate.slice(0, 12)}; the candidate has other changes since`;
  return null;
}

/** Why no approval could count: nobody to verify against, or a first baseline that names no signer for later. */
function trustProblem(context: ApprovalContext, kind: ApprovalKind, signers: string): string | null {
  if (!parseAllowedSigners(signers).length) {
    return kind === 'bootstrap' ? `the base has no ${ALLOWED_SIGNERS_PATH} and no trust root was given (--trust-root), so no one can approve the first baseline` : `${ALLOWED_SIGNERS_PATH} at the base lists no signer`;
  }
  if (kind === 'bootstrap' && !parseAllowedSigners(context.currentSigners ?? '').length) return `the first baseline must add ${ALLOWED_SIGNERS_PATH}, so later changes have someone to approve them`;
  return null;
}

/**
 * Whether a signed approval covers this growth. Approvals whose digest differs are ignored (another
 * change); among those that match, the first that names this repository, base and candidate and whose
 * signature verifies against the trust root approves. Nothing in the candidate can widen the trust root.
 */
export function judgeApprovals(context: ApprovalContext, checks: ApprovalChecks): GrowthVerdict {
  if (!context.growth.length) return { approved: true, approval: null };
  const kind: ApprovalKind = context.baseSigners === null ? 'bootstrap' : 'change';
  const signers = context.baseSigners ?? context.trustRoot ?? '';
  const untrusted = trustProblem(context, kind, signers);
  if (untrusted) return { approved: false, reason: untrusted };
  const matching = context.approvals.filter((approval) => approval.payload.growth === context.digest);
  if (!matching.length) return { approved: false, reason: `no approval covers this growth (${context.digest})` };
  if (!context.repository) return { approved: false, unverifiable: true, reason: 'the repository identity is unknown (--repository host/owner/name), so no approval can be checked' };
  const reasons: string[] = [];
  for (const approval of matching) {
    const rejected = rejection(approval, context, kind, checks);
    if (rejected) {
      reasons.push(rejected);
      continue;
    }
    const signature = checks.verify({ allowedSigners: signers, principal: approval.payload.by, text: canonicalPayload(approval.payload), signature: approval.signature });
    if (signature.state === 'valid') return { approved: true, approval };
    if (signature.state === 'unavailable') return { approved: false, unverifiable: true, reason: signature.reason };
    reasons.push(`${approval.path}: the signature does not verify for ${approval.payload.by} against the ${kind === 'bootstrap' ? 'trust root' : `base ${ALLOWED_SIGNERS_PATH}`} (${signature.reason})`);
  }
  return { approved: false, reason: reasons.join('; ') };
}
