import { describe, expect, it } from 'vitest';
import {
  parseEstimatedGpuBytes,
  parseEstimatedTotalBytes,
  parseLmsLoaded,
  parseLmsModels,
  parseServerPort,
  validateLoadOptions,
} from './lmStudio';
import type { LmStudioModel } from './types/lmStudio';

const models: LmStudioModel[] = [
  { modelKey: 'qwen4-35b-a3b', displayName: 'Qwen4', sizeBytes: 1, maxContextLength: 1048576 },
];

describe('parseLmsModels', () => {
  it('keeps llm entries and drops embeddings', () => {
    const stdout = JSON.stringify([
      {
        type: 'llm',
        modelKey: 'qwen4-35b-a3b',
        displayName: 'Qwen4 35B A3B',
        sizeBytes: 53339214112,
        maxContextLength: 1048576,
      },
      { type: 'embedding', modelKey: 'nomic', displayName: 'Nomic' },
    ]);
    expect(parseLmsModels(stdout)).toEqual([
      {
        modelKey: 'qwen4-35b-a3b',
        displayName: 'Qwen4 35B A3B',
        sizeBytes: 53339214112,
        maxContextLength: 1048576,
      },
    ]);
  });

  it('adds the quantization so quants of one model can be told apart', () => {
    const stdout = JSON.stringify([
      {
        type: 'llm',
        modelKey: 'qwen4-35b-a3b@q4_k_m',
        displayName: 'Qwen4 35B A3B',
        quantization: { name: 'Q4_K_M', bits: 4 },
      },
    ]);
    expect(parseLmsModels(stdout)[0].displayName).toBe('Qwen4 35B A3B (Q4_K_M)');
  });

  it('returns an empty list for non-JSON output', () => {
    expect(parseLmsModels('No models')).toEqual([]);
  });
});

describe('parseLmsLoaded', () => {
  it('reads identifier, model key and context length', () => {
    const stdout = JSON.stringify([
      { identifier: 'qwen4-35b-a3b', modelKey: 'qwen4-35b-a3b', contextLength: 131072 },
    ]);
    expect(parseLmsLoaded(stdout)).toEqual([
      { identifier: 'qwen4-35b-a3b', modelKey: 'qwen4-35b-a3b', contextLength: 131072 },
    ]);
  });

  it('falls back when optional fields are missing', () => {
    expect(parseLmsLoaded(JSON.stringify([{ identifier: 'x' }]))).toEqual([
      { identifier: 'x', modelKey: 'x', contextLength: null },
    ]);
  });

  it('returns an empty list when nothing is loaded', () => {
    expect(parseLmsLoaded('[]')).toEqual([]);
  });
});

describe('validateLoadOptions', () => {
  const valid = {
    modelKey: 'qwen4-35b-a3b',
    contextLength: 131072,
    gpu: '0.64',
    expertsOnCpu: 'off',
  };

  it('accepts sane options', () => {
    expect(validateLoadOptions(valid, models)).toBeNull();
    expect(validateLoadOptions({ ...valid, gpu: 'max' }, models)).toBeNull();
    expect(validateLoadOptions({ ...valid, gpu: 'off' }, models)).toBeNull();
    expect(validateLoadOptions({ ...valid, gpu: '1' }, models)).toBeNull();
  });

  it('accepts expert placement ratios', () => {
    expect(validateLoadOptions({ ...valid, expertsOnCpu: '0.35' }, models)).toBeNull();
    expect(validateLoadOptions({ ...valid, expertsOnCpu: 'max' }, models)).toBeNull();
  });

  it('rejects unknown models, including flag lookalikes', () => {
    expect(validateLoadOptions({ ...valid, modelKey: '--all' }, models)).toMatch(/Unknown model/);
  });

  it('rejects bad GPU ratios', () => {
    expect(validateLoadOptions({ ...valid, gpu: '1.5' }, models)).toMatch(/GPU offload/);
    expect(validateLoadOptions({ ...valid, gpu: '--help' }, models)).toMatch(/GPU offload/);
  });

  it('rejects bad expert placement ratios', () => {
    expect(validateLoadOptions({ ...valid, expertsOnCpu: '2' }, models)).toMatch(/Experts on CPU/);
    expect(validateLoadOptions({ ...valid, expertsOnCpu: '--all' }, models)).toMatch(
      /Experts on CPU/
    );
  });

  it('rejects bad context lengths', () => {
    expect(validateLoadOptions({ ...valid, contextLength: 100 }, models)).toMatch(/Context length/);
    expect(validateLoadOptions({ ...valid, contextLength: 1.5 }, models)).toMatch(/Context length/);
    expect(validateLoadOptions({ ...valid, contextLength: Number.NaN }, models)).toMatch(
      /Context length/
    );
    expect(validateLoadOptions({ ...valid, contextLength: 2_000_000 }, models)).toMatch(/exceeds/);
  });
});

describe('parseEstimatedGpuBytes', () => {
  it('reads GiB from the estimate output', () => {
    const stdout =
      'Model: x\nGPU Offload: 64%\nEstimated GPU Memory:   23.44 GiB\nEstimated Total Memory: 35.61 GiB\n';
    expect(parseEstimatedGpuBytes(stdout)).toBeCloseTo(23.44 * 1024 ** 3, -3);
  });

  it('reads MiB', () => {
    expect(parseEstimatedGpuBytes('Estimated GPU Memory: 512 MiB')).toBe(512 * 1024 ** 2);
  });

  it('returns null when the line is missing', () => {
    expect(parseEstimatedGpuBytes('nothing here')).toBeNull();
  });
});

describe('parseEstimatedTotalBytes', () => {
  it('reads the total line, not the GPU line', () => {
    const stdout = 'Estimated GPU Memory:   23.44 GiB\nEstimated Total Memory: 35.61 GiB\n';
    expect(parseEstimatedTotalBytes(stdout)).toBeCloseTo(35.61 * 1024 ** 3, -3);
  });

  it('returns null when the line is missing', () => {
    expect(parseEstimatedTotalBytes('Estimated GPU Memory: 1 GiB')).toBeNull();
  });
});

describe('parseServerPort', () => {
  it('returns the port of a running server', () => {
    expect(parseServerPort('{"running":true,"port":1234}')).toBe(1234);
  });

  it('returns null when the server is off or output is junk', () => {
    expect(parseServerPort('{"running":false,"port":1234}')).toBeNull();
    expect(parseServerPort('Server: OFF')).toBeNull();
  });
});
