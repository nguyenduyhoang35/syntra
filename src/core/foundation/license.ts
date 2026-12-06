/**
 * License policy for code that a project reuses or ships. It classifies; it does not give legal advice.
 * Anything not on a known list is `unknown` and needs a person, never an automatic yes.
 */
import parseSpdx, { type SpdxNode } from 'spdx-expression-parse';

export type LicenseClass = 'permissive' | 'weak-copyleft' | 'strong-copyleft' | 'source-available' | 'unknown';
export type LicenseDecision = 'allow' | 'review' | 'deny';

// CC-BY-4.0 is left out on purpose: Creative Commons licenses are not written for source code.
const PERMISSIVE = new Set(['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Unlicense', 'CC0-1.0', 'BlueOak-1.0.0', 'Zlib', 'Python-2.0']);
const WEAK_COPYLEFT = new Set(['MPL-2.0', 'LGPL-2.1', 'LGPL-2.1-only', 'LGPL-2.1-or-later', 'LGPL-3.0', 'LGPL-3.0-only', 'LGPL-3.0-or-later', 'EPL-1.0', 'EPL-2.0', 'CDDL-1.0', 'CDDL-1.1']);
const STRONG_COPYLEFT = new Set(['GPL-2.0', 'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0', 'GPL-3.0-only', 'GPL-3.0-or-later', 'AGPL-3.0', 'AGPL-3.0-only', 'AGPL-3.0-or-later', 'SSPL-1.0', 'OSL-3.0']);
// Commons-Clause is not an SPDX identifier, but projects write it on its own.
const SOURCE_AVAILABLE = new Set(['Elastic-2.0', 'BUSL-1.1', 'Commons-Clause', 'PolyForm-Noncommercial-1.0.0', 'PolyForm-Small-Business-1.0.0']);

/** Exceptions that let code link a GPL library without the whole work becoming GPL. */
const LINKING_EXCEPTIONS = new Set([
  'Classpath-exception-2.0',
  'GCC-exception-2.0',
  'GCC-exception-3.1',
  'LGPL-3.0-linking-exception',
  'Linux-syscall-note',
  'Universal-FOSS-exception-1.0',
  'WxWindows-exception-3.1',
  'eCos-exception-2.0',
  'OpenJDK-assembly-exception-1.0',
  'Bison-exception-2.2',
  'Autoconf-exception-3.0',
]);

const NO_LICENSE = /^(UNLICENSED|NOASSERTION|NONE|SEE LICENSE IN .*)$/i;
// The parser scans identifiers with an unanchored pattern, so other characters are refused first.
const SPDX_CHARACTERS = /^[A-Za-z0-9.+:() -]+$/;

const RANK: Record<LicenseClass, number> = { permissive: 0, 'weak-copyleft': 1, unknown: 2, 'strong-copyleft': 3, 'source-available': 4 };

function classOf(id: string): LicenseClass {
  if (PERMISSIVE.has(id)) return 'permissive';
  if (WEAK_COPYLEFT.has(id)) return 'weak-copyleft';
  if (STRONG_COPYLEFT.has(id)) return 'strong-copyleft';
  if (SOURCE_AVAILABLE.has(id)) return 'source-available';
  return 'unknown';
}

const leastRestrictive = (a: LicenseClass, b: LicenseClass): LicenseClass => (RANK[a] <= RANK[b] ? a : b);
const mostRestrictive = (a: LicenseClass, b: LicenseClass): LicenseClass => (RANK[a] >= RANK[b] ? a : b);

/**
 * `A OR B`: the user may pick either, so the least restrictive side. `A AND B`: both apply, so the
 * most restrictive side. `X WITH E`: an exception only adds permissions; a linking exception turns
 * strong copyleft into a case for a person, any other exception leaves the class as it is.
 */
function classOfNode(node: SpdxNode): LicenseClass {
  if ('conjunction' in node) {
    const combine = node.conjunction === 'or' ? leastRestrictive : mostRestrictive;
    return combine(classOfNode(node.left), classOfNode(node.right));
  }
  const base = classOf(node.license);
  if (base === 'strong-copyleft' && node.exception && LINKING_EXCEPTIONS.has(node.exception)) return 'weak-copyleft';
  return base;
}

type Analysis = { licenseClass: LicenseClass; invalid?: string };

function analyse(expression: string | null | undefined): Analysis {
  const text = (expression ?? '').replace(/\s+/g, ' ').trim();
  if (!text || NO_LICENSE.test(text)) return { licenseClass: 'unknown' };
  if (!SPDX_CHARACTERS.test(text)) return { licenseClass: 'unknown', invalid: 'it contains characters an SPDX expression cannot have' };
  let tree: SpdxNode;
  try {
    tree = parseSpdx(text);
  } catch (error) {
    // A single restrictive name that SPDX does not list still says enough to refuse it.
    const restrictive = classOf(text);
    if (restrictive === 'strong-copyleft' || restrictive === 'source-available') return { licenseClass: restrictive };
    return { licenseClass: 'unknown', invalid: (error as Error).message || 'syntax error' };
  }
  return { licenseClass: classOfNode(tree) };
}

/**
 * Class of an SPDX expression: for `A OR B` the most permissive alternative, for `A AND B` the most
 * restrictive part. A missing, `UNLICENSED` or invalid expression is `unknown`.
 */
export function classifyLicense(expression: string | null | undefined): LicenseClass {
  return analyse(expression).licenseClass;
}

/**
 * What to do with reused code under a license when the result is distributed commercially:
 * permissive is allowed; weak copyleft needs a person to check how it is linked; unknown needs a
 * person; strong copyleft and source-available terms are denied by default.
 */
export function licenseDecision(expression: string | null | undefined): { decision: LicenseDecision; licenseClass: LicenseClass; reason: string } {
  const { licenseClass, invalid } = analyse(expression);
  const name = expression?.trim() || 'no license';
  switch (licenseClass) {
    case 'permissive':
      return { decision: 'allow', licenseClass, reason: `${name} is permissive: keep the copyright notice` };
    case 'weak-copyleft':
      return { decision: 'review', licenseClass, reason: `${name} is weak copyleft: a person must check how it is linked and what must be published` };
    case 'unknown':
      if (invalid) return { decision: 'review', licenseClass, reason: `${name} is not a valid SPDX expression (${invalid}): a person must read the license before reuse` };
      return { decision: 'review', licenseClass, reason: `${name} is not a license the policy knows: a person must read it before reuse` };
    case 'strong-copyleft':
      return { decision: 'deny', licenseClass, reason: `${name} is strong copyleft: reusing it can oblige the whole product to be published under it` };
    case 'source-available':
      return { decision: 'deny', licenseClass, reason: `${name} is source-available, not open source: redistribution or competing use is restricted` };
  }
}
