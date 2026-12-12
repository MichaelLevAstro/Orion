import { LMStudioClient } from '@lmstudio/sdk';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readVram } from './systemMetrics';
import type {
  LmStudioAutoGpuOptions,
  LmStudioLoadedModel,
  LmStudioLoadOptions,
  LmStudioMemoryEstimate,
  LmStudioModel,
} from './types/lmStudio';

const QUICK_TIMEOUT_MS = 10_000;
const LOAD_TIMEOUT_MS = 10 * 60_000;
const MIN_CONTEXT_LENGTH = 512;
const MODEL_TTL_SECONDS = 24 * 60 * 60;
const OFFLOAD_RATIO = /^(off|max|0(\.\d+)?|1(\.0+)?)$/;

function toRatio(value: string): 'off' | 'max' | number {
  return value === 'off' || value === 'max' ? value : Number(value);
}

function parseJsonArray(stdout: string): Record<string, unknown>[] {
  try {
    const parsed: unknown = JSON.parse(stdout);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function labelWithQuantization(entry: Record<string, unknown>): string {
  const name =
    typeof entry.displayName === 'string' ? entry.displayName : (entry.modelKey as string);
  const quantization = (entry.quantization as { name?: unknown } | undefined)?.name;
  return typeof quantization === 'string' ? `${name} (${quantization})` : name;
}

export function parseLmsModels(stdout: string): LmStudioModel[] {
  return parseJsonArray(stdout)
    .filter((entry) => entry.type === 'llm' && typeof entry.modelKey === 'string')
    .map((entry) => ({
      modelKey: entry.modelKey as string,
      displayName: labelWithQuantization(entry),
      sizeBytes: typeof entry.sizeBytes === 'number' ? entry.sizeBytes : 0,
      maxContextLength: typeof entry.maxContextLength === 'number' ? entry.maxContextLength : 0,
    }));
}

export function parseLmsLoaded(stdout: string): LmStudioLoadedModel[] {
  return parseJsonArray(stdout)
    .filter((entry) => typeof entry.identifier === 'string')
    .map((entry) => ({
      identifier: entry.identifier as string,
      modelKey: typeof entry.modelKey === 'string' ? entry.modelKey : (entry.identifier as string),
      contextLength: typeof entry.contextLength === 'number' ? entry.contextLength : null,
    }));
}

export function validateLoadOptions(
  options: LmStudioLoadOptions,
  models: LmStudioModel[]
): string | null {
  const model = models.find((candidate) => candidate.modelKey === options.modelKey);
  if (!model) {
    return `Unknown model: ${options.modelKey}`;
  }
  if (!OFFLOAD_RATIO.test(options.gpu)) {
    return 'GPU offload must be "off", "max" or a number between 0 and 1';
  }
  if (!OFFLOAD_RATIO.test(options.expertsOnCpu)) {
    return 'Experts on CPU must be "off", "max" or a number between 0 and 1';
  }
  const { contextLength } = options;
  if (!Number.isInteger(contextLength) || contextLength < MIN_CONTEXT_LENGTH) {
    return `Context length must be a whole number of at least ${MIN_CONTEXT_LENGTH}`;
  }
  if (model.maxContextLength > 0 && contextLength > model.maxContextLength) {
    return `Context length exceeds the model maximum of ${model.maxContextLength}`;
  }
  return null;
}

export function parseServerPort(stdout: string): number | null {
  try {
    const status: unknown = JSON.parse(stdout);
    if (typeof status !== 'object' || status === null) return null;
    const { running, port } = status as { running?: unknown; port?: unknown };
    return running === true && typeof port === 'number' ? port : null;
  } catch {
    return null;
  }
}

const BYTES_PER_UNIT: Record<string, number> = {
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  KB: 1000,
  MB: 1000 ** 2,
  GB: 1000 ** 3,
};

function parseEstimatedBytes(stdout: string, kind: 'GPU' | 'Total'): number | null {
  const match = new RegExp(`Estimated ${kind} Memory:\\s+([\\d.,]+)\\s*([KMG]i?B)`).exec(stdout);
  if (!match) {
    return null;
  }
  const value = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(value) ? value * BYTES_PER_UNIT[match[2]] : null;
}

export const parseEstimatedGpuBytes = (stdout: string) => parseEstimatedBytes(stdout, 'GPU');

export const parseEstimatedTotalBytes = (stdout: string) => parseEstimatedBytes(stdout, 'Total');

function lmsExecutable(): string {
  const bundled = path.join(
    os.homedir(),
    '.lmstudio',
    'bin',
    process.platform === 'win32' ? 'lms.exe' : 'lms'
  );
  return fs.existsSync(bundled) ? bundled : 'lms';
}

function runLms(args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      lmsExecutable(),
      args,
      { timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr.trim() || stdout.trim() || error.message));
        } else {
          resolve(stdout);
        }
      }
    );
  });
}

// No-op when LM Studio is already running; otherwise starts its headless daemon.
async function ensureDaemon(): Promise<void> {
  await runLms(['daemon', 'up'], LOAD_TIMEOUT_MS).catch(() => undefined);
}

export async function listLmStudioModels(): Promise<LmStudioModel[]> {
  await ensureDaemon();
  return parseLmsModels(await runLms(['ls', '--json'], QUICK_TIMEOUT_MS));
}

export async function getLmStudioLoaded(): Promise<LmStudioLoadedModel[]> {
  try {
    return parseLmsLoaded(await runLms(['ps', '--json'], QUICK_TIMEOUT_MS));
  } catch {
    return [];
  }
}

export async function loadLmStudioModel(options: LmStudioLoadOptions): Promise<void> {
  const invalid = validateLoadOptions(options, await listLmStudioModels());
  if (invalid) {
    throw new Error(invalid);
  }
  await unloadAllLmStudioModels();
  await runLms(['server', 'start'], QUICK_TIMEOUT_MS);
  // `lms load` has no flag for keeping MoE expert weights in system RAM, so load through the SDK.
  const client = new LMStudioClient();
  try {
    await client.llm.load(options.modelKey, {
      identifier: options.modelKey,
      ttl: MODEL_TTL_SECONDS,
      verbose: false,
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
      config: {
        contextLength: options.contextLength,
        maxParallelPredictions: 1,
        gpu: {
          ratio: toRatio(options.gpu),
          numCpuExpertLayersRatio: toRatio(options.expertsOnCpu),
        },
      },
    });
  } finally {
    await client[Symbol.asyncDispose]();
  }
}

export async function unloadAllLmStudioModels(): Promise<void> {
  await runLms(['unload', '--all'], QUICK_TIMEOUT_MS);
}

function gpuArgument(percent: number): string {
  if (percent >= 100) return 'max';
  if (percent <= 0) return 'off';
  return (percent / 100).toFixed(2);
}

function runEstimate(modelKey: string, contextLength: number, gpu: string): Promise<string> {
  return runLms(
    ['load', modelKey, '--estimate-only', '--gpu', gpu, '--context-length', String(contextLength)],
    QUICK_TIMEOUT_MS
  );
}

async function estimateGpuBytes(options: LmStudioAutoGpuOptions, percent: number): Promise<number> {
  const stdout = await runEstimate(options.modelKey, options.contextLength, gpuArgument(percent));
  const bytes = parseEstimatedGpuBytes(stdout);
  if (bytes === null) {
    throw new Error('Could not read the GPU memory estimate from LM Studio');
  }
  return bytes;
}

export async function estimateLmStudioMemory(
  options: LmStudioLoadOptions
): Promise<LmStudioMemoryEstimate> {
  const invalid = validateLoadOptions(options, await listLmStudioModels());
  if (invalid) {
    throw new Error(invalid);
  }
  const stdout = await runEstimate(options.modelKey, options.contextLength, options.gpu);
  const gpuBytes = parseEstimatedGpuBytes(stdout);
  const totalBytes = parseEstimatedTotalBytes(stdout);
  if (gpuBytes === null || totalBytes === null) {
    throw new Error('Could not read the memory estimate from LM Studio');
  }
  const vram = await readVram();
  return {
    gpuBytes,
    ramBytes: Math.max(0, totalBytes - gpuBytes),
    freeVramBytes: vram ? vram.totalBytes - vram.usedBytes : null,
    freeRamBytes: os.freemem(),
  };
}

// LM Studio's estimate runs slightly above real use, so fitting it inside the
// currently free VRAM leaves headroom without a separate safety margin.
export async function autoGpuOffload(options: LmStudioAutoGpuOptions): Promise<string> {
  const invalid = validateLoadOptions(
    { ...options, gpu: 'max', expertsOnCpu: 'off' },
    await listLmStudioModels()
  );
  if (invalid) {
    throw new Error(invalid);
  }
  if ((await getLmStudioLoaded()).length > 0) {
    throw new Error('Unload the current model first so free GPU memory can be measured.');
  }
  const vram = await readVram();
  if (!vram) {
    throw new Error('Could not read GPU memory (nvidia-smi not found).');
  }
  const freeBytes = vram.totalBytes - vram.usedBytes;
  const fits = async (percent: number) => (await estimateGpuBytes(options, percent)) <= freeBytes;

  if (await fits(100)) {
    return gpuArgument(100);
  }
  let fitting = 0;
  let tooBig = 100;
  while (tooBig - fitting > 1) {
    const middle = Math.floor((fitting + tooBig) / 2);
    if (await fits(middle)) {
      fitting = middle;
    } else {
      tooBig = middle;
    }
  }
  return gpuArgument(fitting);
}

// Numeric loopback address: "localhost" can resolve to IPv6 first, and LM Studio only listens on IPv4.
export async function getLmStudioServerUrl(): Promise<string | null> {
  const port = parseServerPort(await runLms(['server', 'status', '--json'], QUICK_TIMEOUT_MS));
  return port === null ? null : `http://127.0.0.1:${port}`;
}
