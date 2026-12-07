import { describe, expect, it } from 'vitest';
import { parseNvidiaSmiMemory } from './systemMetrics';

const MIB = 1024 * 1024;

describe('parseNvidiaSmiMemory', () => {
  it('reads a single GPU in MiB', () => {
    expect(parseNvidiaSmiMemory('22933, 24576\n')).toEqual({
      usedBytes: 22933 * MIB,
      totalBytes: 24576 * MIB,
    });
  });

  it('sums several GPUs', () => {
    expect(parseNvidiaSmiMemory('1000, 8000\n2000, 8000\n')).toEqual({
      usedBytes: 3000 * MIB,
      totalBytes: 16000 * MIB,
    });
  });

  it('returns null for empty or unparseable output', () => {
    expect(parseNvidiaSmiMemory('')).toBeNull();
    expect(parseNvidiaSmiMemory('[N/A], [N/A]\n')).toBeNull();
    expect(parseNvidiaSmiMemory('NVIDIA-SMI has failed')).toBeNull();
  });
});
