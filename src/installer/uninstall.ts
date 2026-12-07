import { listProjectDirectory } from '../shared/project-fs';
import { STATE_DIR } from './manifest';
import { rollback, type RollbackResult } from './rollback';

export interface UninstallResult {
  /** Transactions undone, newest first. */
  rolledBack: RollbackResult[];
  /** What stays in the state directory: backups and journals, and data the project's work created. */
  kept: string[];
}

/** Entries of the state directory that only the installer writes; the rest is the project's own data. */
const INSTALLER_STATE = new Set(['transactions', 'backups', 'manifest.json']);

/**
 * Removes everything setup and update installed: rolls back every transaction, newest first, until
 * the project is back to its state before the first install, byte for byte. Without `force`, stops
 * at the first transaction whose files were changed after it, and reports what was already undone in
 * the error. The state directory is kept: it holds the backups and journals, and the runs, specs,
 * memory and gate history the project's work produced; deleting them is the person's decision.
 */
export function uninstall(root: string, { force = false }: { force?: boolean } = {}): UninstallResult {
  const rolledBack: RollbackResult[] = [];
  for (;;) {
    let result: RollbackResult;
    try {
      result = rollback(root, { force });
    } catch (error) {
      const message = (error as Error).message;
      if (message.startsWith('Nothing to roll back')) break;
      const done = rolledBack.length ? `${rolledBack.length} transaction(s) already undone (${rolledBack.map((item) => item.transactionId).join(', ')}); ` : '';
      throw new Error(`${done}stopped: ${message}`);
    }
    rolledBack.push(result);
  }
  if (rolledBack.length === 0) throw new Error('Nothing to uninstall: no Syntra transaction found in this project');
  const kept = listProjectDirectory(root, STATE_DIR).map((name) => `${STATE_DIR}/${name}${INSTALLER_STATE.has(name) ? '' : ' (project data)'}`);
  return { rolledBack, kept };
}
