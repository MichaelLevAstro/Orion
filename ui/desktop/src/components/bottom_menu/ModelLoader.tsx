import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cpu, Info } from 'lucide-react';
import { defineMessages, useIntl } from '../../i18n';
import { acpRefreshProviderDetails, acpSaveProviderConfig } from '../../acp/providers';
import type {
  LmStudioLoadedModel,
  LmStudioMemoryEstimate,
  LmStudioModel,
} from '../../types/lmStudio';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/Tooltip';

const POLL_INTERVAL_MS = 5000;
const LM_STUDIO_PROVIDER_ID = 'lmstudio';
const DEFAULT_CONTEXT_LENGTH = 131072;
const COMMON_CONTEXT_LENGTHS = [4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576];
const DEFAULT_GPU = '0.64';
const DEFAULT_EXPERTS_ON_CPU = 'off';
const ESTIMATE_DEBOUNCE_MS = 400;
const BYTES_PER_GB = 1024 ** 3;

const formatGb = (bytes: number | null): string =>
  bytes === null ? '?' : (bytes / BYTES_PER_GB).toFixed(1);

const exceedsFreeMemory = (memory: LmStudioMemoryEstimate): boolean =>
  memory.ramBytes > memory.freeRamBytes ||
  (memory.freeVramBytes !== null && memory.gpuBytes > memory.freeVramBytes);

const formatContextLength = (tokens: number): string =>
  tokens >= 1048576 ? `${tokens / 1048576}M` : `${tokens / 1024}K`;

const contextOptionsFor = (model: LmStudioModel | undefined): number[] => {
  const max = model?.maxContextLength ?? 0;
  const options = COMMON_CONTEXT_LENGTHS.filter((size) => max === 0 || size <= max);
  return options.length > 0 ? options : [DEFAULT_CONTEXT_LENGTH];
};

const i18n = defineMessages({
  none: {
    id: 'modelLoader.none',
    defaultMessage: 'No model loaded',
  },
  title: {
    id: 'modelLoader.title',
    defaultMessage: 'Local models',
  },
  description: {
    id: 'modelLoader.description',
    defaultMessage:
      'Load or unload models in LM Studio. Unloading frees GPU and system memory but stops any reply in progress.',
  },
  loadedNow: {
    id: 'modelLoader.loadedNow',
    defaultMessage: 'Loaded: {name} ({context} tokens)',
  },
  nothingLoaded: {
    id: 'modelLoader.nothingLoaded',
    defaultMessage: 'No model is loaded.',
  },
  model: {
    id: 'modelLoader.model',
    defaultMessage: 'Model',
  },
  contextLength: {
    id: 'modelLoader.contextLength',
    defaultMessage: 'Context length (tokens)',
  },
  gpuOffload: {
    id: 'modelLoader.gpuOffload',
    defaultMessage: 'GPU offload',
  },
  gpuOffloadHelp: {
    id: 'modelLoader.gpuOffloadHelp',
    defaultMessage:
      'Share of the model that runs on the GPU. 1 or max puts all of it on the GPU: fastest, but needs the most VRAM. 0 or off keeps it all on the CPU. As a rough guide, divide your free VRAM by the memory the model needs at your context length. Lower the value if loading fails or VRAM runs out. Auto does this for you.',
  },
  gpuOffloadAbout: {
    id: 'modelLoader.gpuOffloadAbout',
    defaultMessage: 'About GPU offload',
  },
  expertsOnCpu: {
    id: 'modelLoader.expertsOnCpu',
    defaultMessage: 'Experts on CPU',
  },
  expertsOnCpuHelp: {
    id: 'modelLoader.expertsOnCpuHelp',
    defaultMessage:
      'For mixture-of-experts models only. Share of layers whose expert weights stay in system RAM while attention runs on the GPU. off leaves placement to GPU offload; max keeps all experts in RAM. Set GPU offload to max, then lower this value until VRAM is nearly full: more experts on the GPU is faster. The memory estimate below ignores this setting.',
  },
  expertsOnCpuAbout: {
    id: 'modelLoader.expertsOnCpuAbout',
    defaultMessage: 'About experts on CPU',
  },
  gpuAuto: {
    id: 'modelLoader.gpuAuto',
    defaultMessage: 'Auto',
  },
  gpuAutoCalculating: {
    id: 'modelLoader.gpuAutoCalculating',
    defaultMessage: 'Calculating…',
  },
  memoryNeeds: {
    id: 'modelLoader.memoryNeeds',
    defaultMessage: 'Needs about {vram} GB VRAM and {ram} GB RAM',
  },
  memoryFree: {
    id: 'modelLoader.memoryFree',
    defaultMessage: 'Free now: {vram} GB VRAM, {ram} GB RAM',
  },
  memoryWhileLoaded: {
    id: 'modelLoader.memoryWhileLoaded',
    defaultMessage: 'The loaded model is unloaded first, which frees its memory.',
  },
  load: {
    id: 'modelLoader.load',
    defaultMessage: 'Load',
  },
  loading: {
    id: 'modelLoader.loading',
    defaultMessage: 'Loading…',
  },
  unload: {
    id: 'modelLoader.unload',
    defaultMessage: 'Unload all',
  },
  unloading: {
    id: 'modelLoader.unloading',
    defaultMessage: 'Unloading…',
  },
  unavailable: {
    id: 'modelLoader.unavailable',
    defaultMessage: 'LM Studio was not found. Install it and run it once.',
  },
});

type Busy = 'loading' | 'unloading' | 'estimating' | null;

function useLoadedModels() {
  const [loaded, setLoaded] = useState<LmStudioLoadedModel[]>([]);

  const refresh = useCallback(async () => {
    try {
      setLoaded(await window.electron.getLmStudioLoaded());
    } catch {
      setLoaded([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return { loaded, refresh };
}

export function ModelLoader() {
  const intl = useIntl();
  const { loaded, refresh } = useLoadedModels();
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<LmStudioModel[]>([]);
  const [modelKey, setModelKey] = useState('');
  const [contextLength, setContextLength] = useState(DEFAULT_CONTEXT_LENGTH);
  const [gpu, setGpu] = useState(DEFAULT_GPU);
  const [expertsOnCpu, setExpertsOnCpu] = useState(DEFAULT_EXPERTS_ON_CPU);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [memory, setMemory] = useState<LmStudioMemoryEstimate | null>(null);

  useEffect(() => {
    if (!open || !modelKey || busy !== null) return;
    if (expertsOnCpu.trim() !== DEFAULT_EXPERTS_ON_CPU) {
      setMemory(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      window.electron
        .estimateLmStudioMemory({
          modelKey,
          contextLength,
          gpu: gpu.trim(),
          expertsOnCpu: DEFAULT_EXPERTS_ON_CPU,
        })
        .then((estimate) => {
          if (!cancelled) setMemory(estimate);
        })
        .catch(() => {
          if (!cancelled) setMemory(null);
        });
    }, ESTIMATE_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, modelKey, contextLength, gpu, expertsOnCpu, busy]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    window.electron
      .listLmStudioModels()
      .then((available) => {
        setModels(available);
        setModelKey((current) => current || available[0]?.modelKey || '');
      })
      .catch(() => setError(intl.formatMessage(i18n.unavailable)));
  }, [open, intl]);

  const contextOptions = useMemo(
    () => contextOptionsFor(models.find((model) => model.modelKey === modelKey)),
    [models, modelKey]
  );

  useEffect(() => {
    setContextLength((current) => {
      if (contextOptions.includes(current)) return current;
      const fitting = contextOptions.filter((size) => size <= DEFAULT_CONTEXT_LENGTH);
      return fitting.length > 0 ? fitting[fitting.length - 1] : contextOptions[0];
    });
  }, [contextOptions]);

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const load = () =>
    run('loading', async () => {
      await window.electron.loadLmStudioModel({
        modelKey,
        contextLength,
        gpu: gpu.trim(),
        expertsOnCpu: expertsOnCpu.trim(),
      });
      const serverUrl = await window.electron.getLmStudioServerUrl();
      if (serverUrl) {
        await acpSaveProviderConfig(LM_STUDIO_PROVIDER_ID, [
          { key: 'LMSTUDIO_HOST', value: serverUrl },
        ]);
        await acpRefreshProviderDetails(LM_STUDIO_PROVIDER_ID);
      }
    });

  const calculateGpu = () =>
    run('estimating', async () => {
      setGpu(await window.electron.autoLmStudioGpuOffload({ modelKey, contextLength }));
    });

  const unload = () => run('unloading', () => window.electron.unloadAllLmStudioModels());

  const current = loaded[0];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          className="max-w-40 shrink-0 font-mono text-xs text-text-primary/70"
          title={intl.formatMessage(i18n.title)}
        >
          <Cpu />
          <span className="truncate">
            {current ? current.identifier : intl.formatMessage(i18n.none)}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(i18n.title)}</DialogTitle>
          <DialogDescription>{intl.formatMessage(i18n.description)}</DialogDescription>
        </DialogHeader>

        <p className="text-sm text-text-secondary">
          {current
            ? intl.formatMessage(i18n.loadedNow, {
                name: current.identifier,
                context: current.contextLength ?? '?',
              })
            : intl.formatMessage(i18n.nothingLoaded)}
        </p>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.model)}
          <select
            className="h-9 rounded-md border bg-background-primary px-2 text-sm"
            value={modelKey}
            onChange={(event) => setModelKey(event.target.value)}
            disabled={busy !== null}
          >
            {models.map((model) => (
              <option key={model.modelKey} value={model.modelKey}>
                {model.displayName}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.contextLength)}
          <select
            className="h-9 rounded-md border bg-background-primary px-2 text-sm"
            value={contextLength}
            onChange={(event) => setContextLength(Number(event.target.value))}
            disabled={busy !== null}
          >
            {contextOptions.map((size) => (
              <option key={size} value={size}>
                {formatContextLength(size)}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-1 text-sm">
          <div className="flex items-center gap-1">
            <label htmlFor="model-loader-gpu">{intl.formatMessage(i18n.gpuOffload)}</label>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={intl.formatMessage(i18n.gpuOffloadAbout)}
                  className="text-text-secondary hover:text-text-primary"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-72" sideOffset={4}>
                {intl.formatMessage(i18n.gpuOffloadHelp)}
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="flex gap-2">
            <Input
              id="model-loader-gpu"
              value={gpu}
              onChange={(event) => setGpu(event.target.value)}
              disabled={busy !== null}
            />
            <Button variant="outline" onClick={calculateGpu} disabled={busy !== null || !modelKey}>
              {intl.formatMessage(busy === 'estimating' ? i18n.gpuAutoCalculating : i18n.gpuAuto)}
            </Button>
          </div>
        </div>

        <div className="grid gap-1 text-sm">
          <div className="flex items-center gap-1">
            <label htmlFor="model-loader-experts">{intl.formatMessage(i18n.expertsOnCpu)}</label>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={intl.formatMessage(i18n.expertsOnCpuAbout)}
                  className="text-text-secondary hover:text-text-primary"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-72" sideOffset={4}>
                {intl.formatMessage(i18n.expertsOnCpuHelp)}
              </TooltipContent>
            </Tooltip>
          </div>
          <Input
            id="model-loader-experts"
            value={expertsOnCpu}
            onChange={(event) => setExpertsOnCpu(event.target.value)}
            disabled={busy !== null}
          />
        </div>

        {memory && (
          <div
            role="status"
            className={`grid gap-0.5 text-sm ${
              !current && exceedsFreeMemory(memory) ? 'text-text-danger' : 'text-text-secondary'
            }`}
          >
            <span>
              {intl.formatMessage(i18n.memoryNeeds, {
                vram: formatGb(memory.gpuBytes),
                ram: formatGb(memory.ramBytes),
              })}
            </span>
            <span>
              {intl.formatMessage(i18n.memoryFree, {
                vram: formatGb(memory.freeVramBytes),
                ram: formatGb(memory.freeRamBytes),
              })}
            </span>
            {current && <span>{intl.formatMessage(i18n.memoryWhileLoaded)}</span>}
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-text-danger">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={unload} disabled={busy !== null || !current}>
            {intl.formatMessage(busy === 'unloading' ? i18n.unloading : i18n.unload)}
          </Button>
          <Button onClick={load} disabled={busy !== null || !modelKey}>
            {intl.formatMessage(busy === 'loading' ? i18n.loading : i18n.load)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
