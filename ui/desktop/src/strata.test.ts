import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLaunchArgs,
  commandFromPath,
  findModelFolder,
  findSourceCheckout,
  validateStrataOptions,
} from './strata';

const options = {
  family: 'qwen4-35b-a3b',
  model: 'ultra',
  context: '128k',
  dataDir: '',
  vision: 'on' as const,
};

describe('commandFromPath', () => {
  it('runs a source checkout through python', () => {
    expect(commandFromPath('D:/Strata/terminal/strata.py')).toEqual({
      file: 'python',
      args: ['D:/Strata/terminal/strata.py'],
    });
  });

  it('runs batch wrappers through cmd and executables directly', () => {
    expect(commandFromPath('C:/s/strata.cmd')).toEqual({
      file: 'cmd.exe',
      args: ['/c', 'C:/s/strata.cmd'],
    });
    expect(commandFromPath('C:/s/strata.exe')).toEqual({ file: 'C:/s/strata.exe', args: [] });
  });
});

describe('findSourceCheckout', () => {
  it('finds a Strata source checkout under a parent folder', () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-test-'));
    const script = path.join(parent, 'Strata', 'terminal', 'strata.py');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(script, '');
    try {
      expect(findSourceCheckout(['/nonexistent', parent])).toBe(script);
      expect(findSourceCheckout(['/nonexistent'])).toBeNull();
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });
});

describe('findModelFolder', () => {
  it('skips folders with a partial download and picks a complete one', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-models-'));
    const partial = path.join(base, 'partial');
    const complete = path.join(base, 'complete');
    for (const [dir, files] of [
      [partial, ['a.strata.done', 'b.gguf.part']],
      [complete, ['a.strata.done', 'b.gguf.done']],
    ] as const) {
      fs.mkdirSync(path.join(dir, 'models', 'family'), { recursive: true });
      for (const name of files) fs.writeFileSync(path.join(dir, 'models', 'family', name), '');
    }
    try {
      expect(findModelFolder([path.join(base, 'missing'), partial, complete])).toBe(complete);
      expect(findModelFolder([partial])).toBeNull();
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('validateStrataOptions', () => {
  it('accepts a normal selection', () => {
    expect(validateStrataOptions(options)).toBeNull();
  });

  it('rejects flag lookalikes and bad contexts', () => {
    expect(validateStrataOptions({ ...options, model: '--stop' })).toMatch(/Model/);
    expect(validateStrataOptions({ ...options, family: '-x' })).toMatch(/family/);
    expect(validateStrataOptions({ ...options, context: 'big' })).toMatch(/Context/);
    expect(validateStrataOptions({ ...options, dataDir: '--help' })).toMatch(/folder/);
    expect(validateStrataOptions({ ...options, vision: 'auto' as never })).toMatch(/Image/);
  });
});

describe('buildLaunchArgs', () => {
  it('serves locally on 8080 without questions or a terminal UI', () => {
    const args = buildLaunchArgs(options);
    expect(args.slice(0, 7)).toEqual([
      'launch',
      '--family',
      'qwen4-35b-a3b',
      '--model',
      'ultra',
      '--context',
      '128k',
    ]);
    expect(args.join(' ')).toContain('--vision on');
    expect(args).toContain('--yes');
    expect(args).toContain('--no-tui');
    expect(args.join(' ')).toContain('--access local --port 8080');
    expect(args).not.toContain('--data-dir');
  });

  it('turns image input off when asked', () => {
    expect(buildLaunchArgs({ ...options, vision: 'off' }).join(' ')).toContain('--vision off');
  });

  it('passes the model folder when one is set', () => {
    expect(buildLaunchArgs({ ...options, dataDir: 'D:/StrataData' }).slice(-2)).toEqual([
      '--data-dir',
      'D:/StrataData',
    ]);
  });
});
