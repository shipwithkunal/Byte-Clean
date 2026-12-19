import { describe, expect, it } from 'vitest';
import { formatBytes, formatCount, shortOsName } from './format';

describe('format utilities', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 * 1024 * 8.4)).toBe('8.4 MB');
    expect(formatBytes(1024 * 1024 * 1024 * 156)).toBe('156 GB');
  });

  it('formats counts with thousand separators', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
  });

  it('normalizes Windows OS caption', () => {
    expect(shortOsName('Microsoft Windows 11 Pro', '22631')).toBe('Windows 11');
    expect(shortOsName('Microsoft Windows 10 Enterprise', '19045')).toBe('Windows 10');
    expect(shortOsName('Windows', '26100')).toBe('Windows 11');
  });
});
