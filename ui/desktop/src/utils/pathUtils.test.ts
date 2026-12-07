import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAbsoluteOrionPath, resolveOrionPathRoot, sanitizeOrionPathRoot } from './pathUtils';

describe('resolveOrionPathRoot', () => {
  it('rejects empty and relative values', () => {
    expect(resolveOrionPathRoot(undefined)).toBeUndefined();
    expect(resolveOrionPathRoot('   ')).toBeUndefined();
    expect(resolveOrionPathRoot('relative/root')).toBeUndefined();
  });

  it('retains absolute paths without requiring them to exist', () => {
    const absolute = path.resolve('nonexistent-orion-root');
    expect(resolveOrionPathRoot(`  ${absolute}  `)).toBe(absolute);
  });

  it('expands a home-relative root before validation', () => {
    expect(resolveOrionPathRoot('~')).toBe(os.homedir());
  });

  it('removes a rejected value from the child-process environment', () => {
    const env = { ORION_PATH_ROOT: 'relative/root' };
    expect(sanitizeOrionPathRoot(env)).toBeUndefined();
    expect(env).not.toHaveProperty('ORION_PATH_ROOT');
  });

  it('matches Rust absolute-path handling on Windows', () => {
    expect(isAbsoluteOrionPath('C:\\orion\\root', 'win32')).toBe(true);
    expect(isAbsoluteOrionPath('\\\\server\\share\\orion', 'win32')).toBe(true);
    expect(isAbsoluteOrionPath('C:orion\\root', 'win32')).toBe(false);
    expect(isAbsoluteOrionPath('\\orion\\root', 'win32')).toBe(false);
    expect(isAbsoluteOrionPath('/orion/root', 'win32')).toBe(false);
  });
});
