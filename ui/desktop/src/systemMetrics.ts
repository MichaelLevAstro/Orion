import { execFile } from 'node:child_process';
import os from 'node:os';
import type { MemoryUsage, SystemMetrics } from './types/systemMetrics';

const MIB = 1024 * 1024;

export function parseNvidiaSmiMemory(stdout: string): MemoryUsage | null {
  const gpus = stdout
    .split('\n')
    .map((line) =>
      line
        .trim()
        .split(',')
        .map((field) => Number(field.trim()))
    )
    .filter(([used, total]) => Number.isFinite(used) && Number.isFinite(total) && total > 0);

  if (gpus.length === 0) {
    return null;
  }

  return {
    usedBytes: gpus.reduce((sum, [used]) => sum + used * MIB, 0),
    totalBytes: gpus.reduce((sum, [, total]) => sum + total * MIB, 0),
  };
}

export function readVram(): Promise<MemoryUsage | null> {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=memory.used,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 2000, windowsHide: true },
      (error, stdout) => resolve(error ? null : parseNvidiaSmiMemory(stdout))
    );
  });
}

export async function readSystemMetrics(): Promise<SystemMetrics> {
  const totalBytes = os.totalmem();
  return {
    ram: { usedBytes: totalBytes - os.freemem(), totalBytes },
    vram: await readVram(),
  };
}
