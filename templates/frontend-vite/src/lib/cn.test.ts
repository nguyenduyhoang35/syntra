import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('should keep the last of two conflicting Tailwind classes', () => {
    expect(cn('px-2 text-sm', 'px-4')).toBe('text-sm px-4');
  });

  it('should drop the classes whose condition is false', () => {
    const isHidden: boolean = false;

    expect(cn('rounded', isHidden && 'hidden', null, undefined, 'shadow')).toBe('rounded shadow');
  });
});
