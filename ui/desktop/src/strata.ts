import { execFile, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { StrataLoadOptions, StrataStatus } from './types/strata';

const QUICK_TIMEOUT_MS = 60_000;
// A first start downloads the engine and the model.
const LOAD_TIMEOUT_MS = 60 * 60_000;
const STATUS_TIMEOUT_MS = 1500;
const STRATA_PORT = 8080;
const NAME = /^[a-z0-9][a-z0-9._-]*$/i;
const CONTEXT = /^\d+k$/i;

export const STRATA_URL = `http://127.0.0.1:${STRATA_PORT}`;
const LOAD_CANCELLED = 'Strata load cancelled';

export interface StrataCommand {
  file: string;
  args: string[];
}

export function commandFromPath(cliPath: string): StrataCommand {
  const lower = cliPath.toLowerCase();
  if (lower.endsWith('.py')) return { file: 'python', args: [cliPath] };
  if (lower.endsWith('.cmd') || lower.endsWith('.bat')) {
    return { file: 'cmd.exe', args: ['/c', cliPath] };
  }
  return { file: cliPath, args: [] };
}

function onPath(): string | null {
  const names = process.platform === 'win32' ? ['strata.exe', 'strata.cmd'] : ['strata'];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (dir && fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function installedTerminal(): string | null {
  const binDir = path.join(
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.local', 'share'),
    'Strata',
    'terminal',
    'current',
    'bin'
  );
  const names = process.platform === 'win32' ? ['strata.exe', 'strata.cmd'] : ['strata'];
  const found = names.map((name) => path.join(binDir, name)).find((p) => fs.existsSync(p));
  return found ?? null;
}

const SOURCE_PARENT_NAMES = ['', 'Claude', 'Dev', 'Projects', 'Source', 'Code', 'repos', 'git'];

function sourceCheckoutRoots(): string[] {
  const home = os.homedir();
  const roots = [home, ...['Documents', 'Desktop', 'Downloads'].map((d) => path.join(home, d))];
  if (process.platform === 'win32') {
    for (let code = 'C'.charCodeAt(0); code <= 'Z'.charCodeAt(0); code += 1) {
      const drive = `${String.fromCharCode(code)}:\\`;
      if (fs.existsSync(drive)) roots.push(drive);
    }
  }
  return roots.flatMap((root) => SOURCE_PARENT_NAMES.map((name) => path.join(root, name)));
}

export function findSourceCheckout(parents: string[]): string | null {
  for (const parent of parents) {
    const candidate = path.join(parent, 'Strata', 'terminal', 'strata.py');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function findStrataCli(configured: string | undefined): string | null {
  if (configured && fs.existsSync(configured)) return configured;
  return installedTerminal() ?? onPath() ?? findSourceCheckout(sourceCheckoutRoots());
}

export function validateStrataOptions(options: StrataLoadOptions): string | null {
  if (!NAME.test(options.family)) return 'Model family must be letters, digits, dots, dashes';
  if (!NAME.test(options.model)) return 'Model must be letters, digits, dots, dashes';
  if (!CONTEXT.test(options.context)) return 'Context must look like 128k';
  if (options.vision !== 'on' && options.vision !== 'off') return 'Image input must be on or off';
  if (options.dataDir.startsWith('-')) return 'Data folder is not a valid path';
  return null;
}

export function buildLaunchArgs(options: StrataLoadOptions): string[] {
  const args = [
    'launch',
    '--family',
    options.family,
    '--model',
    options.model,
    '--context',
    options.context,
    '--vision',
    options.vision,
    '--tune',
    'skip',
    '--access',
    'local',
    '--port',
    String(STRATA_PORT),
    '--yes',
    '--no-tui',
  ];
  if (options.dataDir) args.push('--data-dir', options.dataDir);
  return args;
}

let activeLoad: ChildProcess | null = null;
let loadCancelled = false;

function runStrata(
  cliPath: string,
  args: string[],
  timeout: number,
  onChild?: (child: ChildProcess) => void
): Promise<string> {
  const command = commandFromPath(cliPath);
  return new Promise((resolve, reject) => {
    const child = execFile(
      command.file,
      [...command.args, ...args],
      {
        timeout,
        windowsHide: true,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, PYTHONUTF8: '1' },
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              stderr.trim() || stdout.trim().split('\n').slice(-3).join('\n') || error.message
            )
          );
        } else {
          resolve(stdout);
        }
      }
    );
    onChild?.(child);
  });
}

function requireCli(configured: string | undefined): string {
  const cli = findStrataCli(configured);
  if (!cli) {
    throw new Error(
      'Strata was not found. Set the path to strata.exe, strata.cmd or terminal/strata.py.'
    );
  }
  return cli;
}

export async function getStrataStatus(): Promise<StrataStatus> {
  try {
    const response = await fetch(`${STRATA_URL}/v1/models`, {
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    const body = (await response.json()) as { data?: { id?: string; context_length?: number }[] };
    const model = body.data?.[0];
    return {
      running: typeof model?.id === 'string',
      modelId: model?.id ?? null,
      contextLength: typeof model?.context_length === 'number' ? model.context_length : null,
    };
  } catch {
    return { running: false, modelId: null, contextLength: null };
  }
}

export async function unloadStrata(configured: string | undefined): Promise<void> {
  await runStrata(requireCli(configured), ['launch', '--stop'], QUICK_TIMEOUT_MS);
}

export async function loadStrata(
  options: StrataLoadOptions,
  configured: string | undefined
): Promise<void> {
  const invalid = validateStrataOptions(options);
  if (invalid) throw new Error(invalid);
  const cli = requireCli(configured);
  if ((await getStrataStatus()).running) {
    await unloadStrata(configured);
  }
  loadCancelled = false;
  try {
    await runStrata(cli, buildLaunchArgs(options), LOAD_TIMEOUT_MS, (child) => {
      activeLoad = child;
    });
  } catch (error) {
    if (loadCancelled) throw new Error(LOAD_CANCELLED, { cause: error });
    throw error;
  } finally {
    activeLoad = null;
  }
}

export function cancelStrataLoad(): boolean {
  const child = activeLoad;
  if (!child?.pid) return false;
  loadCancelled = true;
  if (process.platform === 'win32') {
    // The launcher spawns setup and engine children that survive a plain kill.
    execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  } else {
    child.kill('SIGTERM');
  }
  return true;
}

function hasCompleteModels(dir: string): boolean {
  const files: string[] = [];
  const walk = (current: string, depth: number) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory() && depth < 2) walk(path.join(current, entry.name), depth + 1);
      else files.push(entry.name);
    }
  };
  try {
    walk(path.join(dir, 'models'), 0);
  } catch {
    return false;
  }
  return files.some((name) => name.endsWith('.done')) && !files.some((n) => n.endsWith('.part'));
}

export function findModelFolder(candidates: string[]): string | null {
  return candidates.find(hasCompleteModels) ?? null;
}

export function findExistingModelFolder(): string {
  const defaultDir = path.join(
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.local', 'share'),
    'Strata',
    'Strata-data'
  );
  const candidates = [
    defaultDir,
    ...sourceCheckoutRoots().map((root) => path.join(root, 'StrataData')),
  ];
  const found = findModelFolder(candidates);
  return found && found !== defaultDir ? found : '';
}
