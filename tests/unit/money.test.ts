import { describe, expect, it } from 'vitest';
import { centsToInput, formatCents, formatCentsPlain, parseYuanToCents } from '@/domain/money';

describe('money', () => {
  it('parses yuan strings into integer cents without float drift', () => {
    expect(parseYuanToCents('12.3')).toBe(1230);
    expect(parseYuanToCents('0.1')).toBe(10);
    expect(parseYuanToCents('19.99')).toBe(1999);
    expect(parseYuanToCents('0')).toBe(0);
    expect(parseYuanToCents('  ¥1,234.50 ')).toBe(123450);
    expect(parseYuanToCents(12.34)).toBe(1234);
  });

  it('rejects invalid yuan input', () => {
    expect(parseYuanToCents('')).toBeNull();
    expect(parseYuanToCents('abc')).toBeNull();
    expect(parseYuanToCents('-1')).toBeNull();
    expect(parseYuanToCents('1.234')).toBeNull();
    expect(parseYuanToCents('1.2.3')).toBeNull();
    expect(parseYuanToCents(null)).toBeNull();
    expect(parseYuanToCents(Number.NaN)).toBeNull();
  });

  it('formats cents', () => {
    expect(formatCents(0)).toBe('¥0.00');
    expect(formatCents(1230)).toBe('¥12.30');
    expect(formatCents(-505)).toBe('-¥5.05');
    expect(formatCents(100000000)).toBe('¥1000000.00');
    expect(formatCents(null)).toBe('¥0.00');
    expect(formatCentsPlain(1205)).toBe('12.05');
    expect(centsToInput(1230)).toBe('12.30');
    expect(centsToInput(null)).toBe('');
  });
});
