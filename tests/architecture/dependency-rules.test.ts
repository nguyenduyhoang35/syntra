import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { analyzeSources, defaultMaintainabilityConfig } from '../../src/core/maintainability';
import { REPO_ROOT } from '../helpers/repo-root';

/**
 * Module dependency rules from docs/v2/05 §4 and docs/v2/06 §3. The Core must stay
 * provider-independent (ADR-003, NFR-03).
 */
const SRC = join(REPO_ROOT, 'src');

const FORBIDDEN: Record<string, string[]> = {
  // The CLI parses and renders; it reaches the system through the app layer (docs/v2/06 §3).
  cli: ['adapters', 'installer', 'isolation'],
  core: ['adapters', 'installer', 'cli', 'app', 'isolation'],
  registry: ['core', 'adapters', 'installer', 'cli', 'app', 'quality'],
  installer: ['adapters', 'core', 'cli', 'app'],
  quality: ['adapters', 'installer', 'cli', 'app'],
  adapters: ['installer', 'cli', 'app'],
  shared: ['core', 'registry', 'adapters', 'installer', 'cli', 'app', 'quality', 'integrations', 'isolation'],
  // Isolation providers (W2.2-09) enforce a policy; they never decide it or reach into the app.
  isolation: ['adapters', 'installer', 'cli', 'app', 'quality', 'registry'],
};

/**
 * Imports that break a rule above and are recorded as debt (docs/engineering/tech-debt-register.md).
 * A new violation fails; an entry that no longer occurs must be removed, so the list only shrinks.
 */
const KNOWN_VIOLATIONS: Record<string, string> = {
  'src/cli/main.ts → ../installer': 'TD-05: doctor, rollback and uninstall are called from the CLI without an app use case',
  'src/cli/run-commands.ts → ../isolation': 'TD-05: the isolation platform matrix is printed without an app use case',
};

const HOST_FORMAT_MARKERS = [/\.claude\//, /\.codex\//, /CLAUDE\.md/, /AGENTS\.md/, /settings\.json/, /config\.toml/];

function listTsFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return listTsFiles(fullPath);
    return entry.name.endsWith('.ts') ? [fullPath] : [];
  });
}

function topModule(file: string): string {
  return relative(SRC, file).split(sep)[0] ?? '';
}

function importedModules(file: string): Array<{ specifier: string; module: string | null }> {
  const source = readFileSync(file, 'utf8');
  const specifiers = [...source.matchAll(/(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]/g)].map(
    (match) => match[1]!,
  );
  return specifiers.map((specifier) => {
    if (!specifier.startsWith('.')) return { specifier, module: null };
    const target = resolve(dirname(file), specifier);
    return { specifier, module: target.startsWith(SRC) ? topModule(target) : null };
  });
}

describe('module dependency rules', () => {
  const files = listTsFiles(SRC);

  it('should find source files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  const forbiddenImports = files.flatMap((file) => {
    const forbidden = FORBIDDEN[topModule(file)] ?? [];
    return importedModules(file)
      .filter(({ module }) => module !== null && forbidden.includes(module))
      .map(({ specifier }) => `${relative(REPO_ROOT, file).split(sep).join('/')} → ${specifier}`);
  });

  it('should not import forbidden modules, apart from the recorded debt', () => {
    expect(forbiddenImports.filter((violation) => !(violation in KNOWN_VIOLATIONS))).toEqual([]);
  });

  it('should remove a recorded violation once it is fixed', () => {
    expect(Object.keys(KNOWN_VIOLATIONS).filter((violation) => !forbiddenImports.includes(violation))).toEqual([]);
  });

  it('should keep adapters independent of each other', () => {
    const violations = files
      .filter((file) => topModule(file) === 'adapters')
      .flatMap((file) => {
        const ownAdapter = relative(join(SRC, 'adapters'), file).split(sep)[0];
        return importedModules(file)
          .filter(({ specifier }) => /adapters\/(claude-code|codex)/.test(resolve(dirname(file), specifier)))
          .filter(({ specifier }) => !resolve(dirname(file), specifier).includes(`adapters${sep}${ownAdapter}`))
          .map(({ specifier }) => `${relative(REPO_ROOT, file)} → ${specifier}`);
      });

    expect(violations).toEqual([]);
  });

  it('should not reference host file formats inside the Core', () => {
    const violations = files
      .filter((file) => topModule(file) === 'core')
      .filter((file) => HOST_FORMAT_MARKERS.some((marker) => marker.test(readFileSync(file, 'utf8'))))
      .map((file) => relative(REPO_ROOT, file));

    expect(violations).toEqual([]);
  });

  it('should let the CLI use a Core module only through its index, never a file inside it', () => {
    const violations = files
      .filter((file) => topModule(file) === 'cli')
      .flatMap((file) =>
        importedModules(file)
          .filter(({ module }) => module === 'core')
          .filter(({ specifier }) => relative(join(SRC, 'core'), resolve(dirname(file), specifier)).split(sep).length > 1)
          .map(({ specifier }) => `${relative(REPO_ROOT, file)} → ${specifier}`),
      );

    expect(violations).toEqual([]);
  });

  it('should have no runtime import cycle between source files', () => {
    const sources = files.map((file) => ({ path: relative(REPO_ROOT, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }));

    const cycles = analyzeSources(ts, sources, defaultMaintainabilityConfig()).filter((finding) => finding.rule === 'import-cycle');

    expect(cycles.map((cycle) => cycle.symbol)).toEqual([]);
  });
});
