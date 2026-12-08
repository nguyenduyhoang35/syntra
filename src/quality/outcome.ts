import type { GateEvidenceItem, GateOutcome } from './engine';

export interface OutcomeParts {
  status: GateOutcome['status'];
  reason: string | null;
  command: string | null;
  evidence?: GateEvidenceItem[];
  checksum?: string | null;
  exitCode?: number | null;
}

/** A gate outcome from named parts; evidence, checksum and exit code default to none. */
export const gateOutcome = ({ status, reason, command, evidence = [], checksum = null, exitCode = null }: OutcomeParts): GateOutcome => ({ status, reason, command, exitCode, evidence, checksum });
