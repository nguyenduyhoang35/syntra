// Types for spdx-expression-parse 5.0.0, which ships none.
declare module 'spdx-expression-parse' {
  export interface LicenseNode {
    license: string;
    plus?: true;
    exception?: string;
  }
  export interface ConjunctionNode {
    left: SpdxNode;
    conjunction: 'and' | 'or';
    right: SpdxNode;
  }
  export type SpdxNode = LicenseNode | ConjunctionNode;

  /** Parses an SPDX license expression; throws on any syntax error or unknown identifier. */
  function parse(source: string): SpdxNode;
  export default parse;
}
