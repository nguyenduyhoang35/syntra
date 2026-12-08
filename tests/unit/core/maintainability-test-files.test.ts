import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { measureTestFile } from '../../../src/core/maintainability';

const weakenings = (body: string) => measureTestFile(ts, ts.createSourceFile('a.test.ts', body, ts.ScriptTarget.Latest, true)).weakened.map((item) => item.how);

describe('self comparison in a test', () => {
  it.each([
    ['an identifier', 'expect(sum).toBe(sum);'],
    ['a property path', 'expect(result.items).toStrictEqual(result.items);'],
    ['spacing aside', 'expect(a . b).toEqual(a.b);'],
  ])('should flag %s compared with itself', (_, line) => {
    expect(weakenings(line)).toEqual(['self-comparison']);
  });

  it.each([
    ['two calls, which may differ (a cache or singleton test)', 'expect(instance()).toBe(instance());'],
    ['two different values', 'expect(sum).toBe(total);'],
    ['a negated matcher', 'expect(sum).not.toBe(sum);'],
    ['a matcher that takes no expected value', 'expect(sum).toBeDefined();'],
    ['an element access', 'expect(list[i]).toBe(list[i]);'],
  ])('should not flag %s', (_, line) => {
    expect(weakenings(line)).toEqual([]);
  });

  it('should still count the call as an assertion', () => {
    expect(measureTestFile(ts, ts.createSourceFile('a.test.ts', 'expect(sum).toBe(sum);', ts.ScriptTarget.Latest, true)).assertions).toBe(1);
  });
});
