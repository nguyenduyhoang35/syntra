import type * as TS from 'typescript';
import type { Finding } from './model';
import type { TypeScriptApi } from './measure';

export interface ExportUse {
  /** Names a file exports from its own declarations (default exports are left out: frameworks load them). */
  exported: Array<{ name: string; line: number }>;
  /** How often each identifier occurs in the file, declarations included. */
  identifiers: Map<string, number>;
}

function declaredNames(ts: TypeScriptApi, statement: TS.Statement): string[] {
  if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.flatMap((declaration) => (ts.isIdentifier(declaration.name) ? [declaration.name.text] : []));
  const named = statement as TS.Statement & { name?: TS.Node };
  return named.name && ts.isIdentifier(named.name) ? [named.name.text] : [];
}

function isNamedExport(ts: TypeScriptApi, statement: TS.Statement): boolean {
  const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
  const has = (kind: TS.SyntaxKind) => modifiers?.some((modifier) => modifier.kind === kind) === true;
  return has(ts.SyntaxKind.ExportKeyword) && !has(ts.SyntaxKind.DefaultKeyword) && !has(ts.SyntaxKind.DeclareKeyword);
}

/** The file's own exports and the identifiers it uses, for the cross-file `unused-export` rule. */
export function exportUse(ts: TypeScriptApi, source: TS.SourceFile): ExportUse {
  const exported = source.statements
    .filter((statement) => isNamedExport(ts, statement))
    .flatMap((statement) => declaredNames(ts, statement).map((name) => ({ name, line: source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1 })));
  const identifiers = new Map<string, number>();
  const visit = (node: TS.Node): void => {
    if (ts.isIdentifier(node)) identifiers.set(node.text, (identifiers.get(node.text) ?? 0) + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { exported, identifiers };
}

/**
 * Exports that nothing uses: the name occurs nowhere else in the measured files and only in its own
 * declaration. Files matching `entryPoints` are left out, since code outside the project imports them.
 * A name re-exported by an index file counts as used, as does any use from a test.
 */
export function unusedExportFindings(files: ReadonlyMap<string, ExportUse>, isEntryPoint: (path: string) => boolean): Finding[] {
  const total = new Map<string, number>();
  for (const use of files.values()) for (const [name, count] of use.identifiers) total.set(name, (total.get(name) ?? 0) + count);
  const findings: Finding[] = [];
  for (const [file, use] of files) {
    if (isEntryPoint(file)) continue;
    for (const { name, line } of use.exported) {
      const own = use.identifiers.get(name) ?? 0;
      if (own > 1 || (total.get(name) ?? 0) > own) continue;
      findings.push({ rule: 'unused-export', file, symbol: name, line, value: 1, limit: 0, message: `"${name}" is exported but used nowhere in the measured files; delete it, or list the file in entryPoints if code outside the project imports it` });
    }
  }
  return findings;
}
