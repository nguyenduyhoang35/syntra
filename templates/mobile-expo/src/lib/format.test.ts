import { formatCurrency, truncate } from './format';

describe('truncate', () => {
  it('should keep a string that fits', () => {
    expect(truncate('Hello', 5)).toBe('Hello');
  });

  it('should cut a longer string and mark the cut', () => {
    expect(truncate('Hello world', 5)).toBe('Hello...');
  });
});

describe('formatCurrency', () => {
  it('should format US dollars by default', () => {
    expect(formatCurrency(1234.5)).toBe('$1,234.50');
  });
});
