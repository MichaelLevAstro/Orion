import { useEffect, useState } from 'react';
import { defineMessages, useIntl } from '../../i18n';
import type { MemoryUsage, SystemMetrics } from '../../types/systemMetrics';

const POLL_INTERVAL_MS = 2000;
const BYTES_PER_GB = 1024 ** 3;

const i18n = defineMessages({
  ram: {
    id: 'systemMemoryBars.ram',
    defaultMessage: 'RAM',
  },
  vram: {
    id: 'systemMemoryBars.vram',
    defaultMessage: 'VRAM',
  },
  usage: {
    id: 'systemMemoryBars.usage',
    defaultMessage: '{label}: {used} of {total} GB in use',
  },
});

const getBarColor = (percentage: number): string => {
  if (percentage <= 75) return 'bg-text-primary/50';
  if (percentage <= 90) return 'bg-orange-500';
  return 'bg-red-500';
};

const formatGb = (bytes: number): string => (bytes / BYTES_PER_GB).toFixed(1);

function useSystemMetrics(): SystemMetrics | null {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      if (document.hidden) return;
      try {
        const next = await window.electron.getSystemMetrics();
        if (!cancelled) setMetrics(next);
      } catch {
        if (!cancelled) setMetrics(null);
      }
    };

    void refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return metrics;
}

function MemoryBar({ label, usage }: { label: string; usage: MemoryUsage }) {
  const intl = useIntl();
  const percentage = Math.min(100, Math.round((usage.usedBytes / usage.totalBytes) * 100));
  const used = formatGb(usage.usedBytes);
  const total = formatGb(usage.totalBytes);

  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentage}
      aria-label={intl.formatMessage(i18n.usage, { label, used, total })}
      title={intl.formatMessage(i18n.usage, { label, used, total })}
      className="flex flex-col items-center gap-1 text-[10px] font-mono leading-none text-text-primary/70"
    >
      <span>{percentage}%</span>
      <div className="flex h-24 w-2 flex-col justify-end overflow-hidden rounded-full bg-background-tertiary">
        <div className={`w-full ${getBarColor(percentage)}`} style={{ height: `${percentage}%` }} />
      </div>
      <span>{label}</span>
    </div>
  );
}

export function SystemMemoryBars() {
  const intl = useIntl();
  const metrics = useSystemMetrics();
  if (!metrics) return null;

  return (
    <div className="flex shrink-0 flex-row items-end gap-2 self-end whitespace-nowrap px-2 pb-3">
      <MemoryBar label={intl.formatMessage(i18n.ram)} usage={metrics.ram} />
      {metrics.vram && <MemoryBar label={intl.formatMessage(i18n.vram)} usage={metrics.vram} />}
    </div>
  );
}
