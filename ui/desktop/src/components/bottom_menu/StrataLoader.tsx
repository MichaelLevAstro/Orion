import { useCallback, useEffect, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { defineMessages, useIntl } from '../../i18n';
import { acpRefreshProviderDetails, acpSaveProviderConfig } from '../../acp/providers';
import type { StrataStatus, StrataVision } from '../../types/strata';
import { useModelAndProvider } from '../ModelAndProviderContext';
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

const POLL_INTERVAL_MS = 5000;
const STRATA_PROVIDER_ID = 'strata';
const FAMILY = 'qwen4-35b-a3b';
const BUILDS = [
  { model: 'ultra', label: 'Ultra (28 GB)' },
  { model: 'balanced', label: 'Balanced (23 GB)' },
  { model: 'compact', label: 'Compact (11 GB)' },
];
const CONTEXTS = ['32k', '64k', '128k'];
const SAVED_KEY = 'strataLoader';

interface Saved {
  model: string;
  context: string;
  dataDir: string;
  vision: StrataVision;
}

const readSaved = (): Saved => {
  const fallback = { model: BUILDS[0].model, context: '128k', dataDir: '', vision: 'on' as const };
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(SAVED_KEY) ?? '{}') };
  } catch {
    return fallback;
  }
};

const i18n = defineMessages({
  off: {
    id: 'strataLoader.off',
    defaultMessage: 'Strata: off',
  },
  title: {
    id: 'strataLoader.title',
    defaultMessage: 'Strata (local)',
  },
  description: {
    id: 'strataLoader.description',
    defaultMessage:
      'Start or stop the local Strata engine. The first start downloads the engine and the model and can take a long while; later starts take a few minutes.',
  },
  loadedNow: {
    id: 'strataLoader.loadedNow',
    defaultMessage: 'Running: {name} ({context} tokens)',
  },
  notRunning: {
    id: 'strataLoader.notRunning',
    defaultMessage: 'Strata is not running.',
  },
  model: {
    id: 'strataLoader.model',
    defaultMessage: 'Model',
  },
  contextLength: {
    id: 'strataLoader.contextLength',
    defaultMessage: 'Context length (tokens)',
  },
  vision: {
    id: 'strataLoader.vision',
    defaultMessage: 'Image input',
  },
  visionOn: {
    id: 'strataLoader.visionOn',
    defaultMessage: 'On',
  },
  visionOff: {
    id: 'strataLoader.visionOff',
    defaultMessage: 'Off',
  },
  dataFolder: {
    id: 'strataLoader.dataFolder',
    defaultMessage: 'Model folder (optional)',
  },
  command: {
    id: 'strataLoader.command',
    defaultMessage: 'Strata command',
  },
  commandMissing: {
    id: 'strataLoader.commandMissing',
    defaultMessage:
      'Strata was not found. Enter the path to strata.exe, strata.cmd or terminal/strata.py.',
  },
  start: {
    id: 'strataLoader.start',
    defaultMessage: 'Start',
  },
  starting: {
    id: 'strataLoader.starting',
    defaultMessage: 'Starting…',
  },
  cancel: {
    id: 'strataLoader.cancel',
    defaultMessage: 'Cancel',
  },
  stop: {
    id: 'strataLoader.stop',
    defaultMessage: 'Stop',
  },
  stopping: {
    id: 'strataLoader.stopping',
    defaultMessage: 'Stopping…',
  },
});

type Busy = 'starting' | 'stopping' | null;

function useStrataStatus() {
  const [status, setStatus] = useState<StrataStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await window.electron.getStrataStatus());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return { status, refresh };
}

interface StrataLoaderProps {
  sessionId: string | null;
  onModelChanged: (selection: { model: string; provider: string }) => void;
}

export function StrataLoader({ sessionId, onModelChanged }: StrataLoaderProps) {
  const intl = useIntl();
  const { changeModel } = useModelAndProvider();
  const { status, refresh } = useStrataStatus();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Saved>(readSaved);
  const [cliFound, setCliFound] = useState(true);
  const [command, setCommand] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    window.electron
      .findStrataModelFolder()
      .then((folder) => {
        if (!folder) return;
        setSaved((previous) => {
          if (previous.dataDir) return previous;
          const next = { ...previous, dataDir: folder };
          localStorage.setItem(SAVED_KEY, JSON.stringify(next));
          return next;
        });
      })
      .catch(() => undefined);
    window.electron
      .isStrataCliFound()
      .then(setCliFound)
      .catch(() => setCliFound(false));
  }, [open]);

  const update = (change: Partial<Saved>) => {
    const next = { ...saved, ...change };
    setSaved(next);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  };

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    cancelled.current = false;
    try {
      await action();
    } catch (err) {
      if (!cancelled.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const start = () =>
    run('starting', async () => {
      if (command.trim()) {
        await window.electron.setStrataCommand(command);
      }
      const url = await window.electron.loadStrata({
        family: FAMILY,
        model: saved.model,
        context: saved.context,
        dataDir: saved.dataDir.trim(),
        vision: saved.vision,
      });
      setCliFound(true);
      await acpSaveProviderConfig(STRATA_PROVIDER_ID, [{ key: 'STRATA_HOST', value: url }]);
      await acpRefreshProviderDetails(STRATA_PROVIDER_ID);
      const { modelId } = await window.electron.getStrataStatus();
      if (!modelId) return;
      const switched = await changeModel(sessionId, {
        name: modelId,
        provider: STRATA_PROVIDER_ID,
        subtext: intl.formatMessage(i18n.title),
      });
      if (switched) onModelChanged({ model: modelId, provider: STRATA_PROVIDER_ID });
    });

  const stop = () => run('stopping', () => window.electron.unloadStrata());

  const cancel = async () => {
    cancelled.current = true;
    await window.electron.cancelStrataLoad();
  };

  const running = status?.running ? status : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          className="max-w-40 shrink-0 font-mono text-xs text-text-primary/70"
          title={intl.formatMessage(i18n.title)}
        >
          <Layers />
          <span className="truncate">{running?.modelId ?? intl.formatMessage(i18n.off)}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(i18n.title)}</DialogTitle>
          <DialogDescription>{intl.formatMessage(i18n.description)}</DialogDescription>
        </DialogHeader>

        <p className="text-sm text-text-secondary">
          {running
            ? intl.formatMessage(i18n.loadedNow, {
                name: running.modelId,
                context: running.contextLength ?? '?',
              })
            : intl.formatMessage(i18n.notRunning)}
        </p>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.model)}
          <select
            className="h-9 rounded-md border bg-background-primary px-2 text-sm"
            value={saved.model}
            onChange={(event) => update({ model: event.target.value })}
            disabled={busy !== null}
          >
            {BUILDS.map((build) => (
              <option key={build.model} value={build.model}>
                {build.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.contextLength)}
          <select
            className="h-9 rounded-md border bg-background-primary px-2 text-sm"
            value={saved.context}
            onChange={(event) => update({ context: event.target.value })}
            disabled={busy !== null}
          >
            {CONTEXTS.map((size) => (
              <option key={size} value={size}>
                {size.toUpperCase()}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.vision)}
          <select
            className="h-9 rounded-md border bg-background-primary px-2 text-sm"
            value={saved.vision}
            onChange={(event) => update({ vision: event.target.value as StrataVision })}
            disabled={busy !== null}
          >
            <option value="on">{intl.formatMessage(i18n.visionOn)}</option>
            <option value="off">{intl.formatMessage(i18n.visionOff)}</option>
          </select>
        </label>

        <label className="grid gap-1 text-sm">
          {intl.formatMessage(i18n.dataFolder)}
          <Input
            value={saved.dataDir}
            onChange={(event) => update({ dataDir: event.target.value })}
            disabled={busy !== null}
          />
        </label>

        {!cliFound && (
          <label className="grid gap-1 text-sm">
            {intl.formatMessage(i18n.command)}
            <Input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              disabled={busy !== null}
            />
            <span className="text-text-danger">{intl.formatMessage(i18n.commandMissing)}</span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-sm text-text-danger">
            {error}
          </p>
        )}

        <DialogFooter>
          {busy === 'starting' ? (
            <Button variant="outline" onClick={cancel}>
              {intl.formatMessage(i18n.cancel)}
            </Button>
          ) : (
            <Button variant="outline" onClick={stop} disabled={busy !== null || !running}>
              {intl.formatMessage(busy === 'stopping' ? i18n.stopping : i18n.stop)}
            </Button>
          )}
          <Button onClick={start} disabled={busy !== null}>
            {intl.formatMessage(busy === 'starting' ? i18n.starting : i18n.start)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
