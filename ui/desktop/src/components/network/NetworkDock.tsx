import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { defineMessages, useIntl } from '../../i18n';
import { Button } from '../ui/button';
import { NetworkPanel } from './NetworkPanel';

const OPEN_KEY = 'network_panel_open';
const WIDTH_KEY = 'network_panel_width';
const DEFAULT_WIDTH = 440;
const MIN_WIDTH = 320;
const MAX_WIDTH = 900;

const i18n = defineMessages({
  show: { id: 'networkDock.show', defaultMessage: 'Show network panel' },
  hide: { id: 'networkDock.hide', defaultMessage: 'Hide network panel' },
});

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));

export function useNetworkDock() {
  const [isOpen, setIsOpen] = useState(() => localStorage.getItem(OPEN_KEY) === 'true');
  const [width, setWidth] = useState(() => {
    const stored = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(stored) && stored > 0 ? clampWidth(stored) : DEFAULT_WIDTH;
  });

  useEffect(() => {
    localStorage.setItem(OPEN_KEY, String(isOpen));
  }, [isOpen]);

  useEffect(() => {
    localStorage.setItem(WIDTH_KEY, String(width));
  }, [width]);

  const resize = useCallback((next: number) => setWidth(clampWidth(next)), []);

  return { isOpen, setIsOpen, width, setWidth: resize };
}

export function NetworkDockToggle({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
  const intl = useIntl();
  const label = intl.formatMessage(isOpen ? i18n.hide : i18n.show);
  return (
    <Button
      variant="ghost"
      size="xs"
      title={label}
      aria-label={label}
      aria-pressed={isOpen}
      onClick={onToggle}
      className="no-drag hover:!bg-background-tertiary"
    >
      <Activity className="size-4" />
    </Button>
  );
}

interface NetworkDockProps {
  width: number;
  onResize: (width: number) => void;
  onClose: () => void;
}

export function NetworkDock({ width, onResize, onClose }: NetworkDockProps) {
  const dragging = useRef<{ startX: number; startWidth: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleMouseDown = useCallback(
    (event: React.MouseEvent) => {
      dragging.current = { startX: event.clientX, startWidth: width };
      setIsDragging(true);
      event.preventDefault();
    },
    [width]
  );

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!dragging.current) return;
      onResize(dragging.current.startWidth + (dragging.current.startX - event.clientX));
    };
    const handleMouseUp = () => {
      dragging.current = null;
      setIsDragging(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onResize]);

  return (
    <div
      className="relative h-full shrink-0 p-2 pl-0"
      style={{ width, userSelect: isDragging ? 'none' : undefined }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        className="absolute left-0 top-0 h-full w-2 cursor-col-resize transition-colors hover:bg-border-primary/30"
        onMouseDown={handleMouseDown}
      />
      <NetworkPanel onClose={onClose} />
    </div>
  );
}
