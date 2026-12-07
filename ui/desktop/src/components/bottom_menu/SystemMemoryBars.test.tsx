import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../i18n/test-utils';
import type { SystemMetrics } from '../../types/systemMetrics';
import { SystemMemoryBars } from './SystemMemoryBars';

const GB = 1024 ** 3;
const getSystemMetrics = vi.fn<() => Promise<SystemMetrics>>();

function renderBars() {
  return render(
    <IntlTestWrapper>
      <SystemMemoryBars />
    </IntlTestWrapper>
  );
}

describe('SystemMemoryBars', () => {
  beforeEach(() => {
    Object.assign(window.electron, { getSystemMetrics });
  });

  afterEach(() => {
    getSystemMetrics.mockReset();
  });

  it('shows RAM and VRAM bars with usage', async () => {
    getSystemMetrics.mockResolvedValue({
      ram: { usedBytes: 32 * GB, totalBytes: 64 * GB },
      vram: { usedBytes: 22 * GB, totalBytes: 24 * GB },
    });
    renderBars();

    const ram = await screen.findByRole('meter', { name: 'RAM: 32.0 of 64.0 GB in use' });
    const vram = await screen.findByRole('meter', { name: 'VRAM: 22.0 of 24.0 GB in use' });
    expect(ram.getAttribute('aria-valuenow')).toBe('50');
    expect(vram.getAttribute('aria-valuenow')).toBe('92');
  });

  it('omits the VRAM bar when no GPU is reported', async () => {
    getSystemMetrics.mockResolvedValue({
      ram: { usedBytes: 8 * GB, totalBytes: 16 * GB },
      vram: null,
    });
    renderBars();

    await screen.findByRole('meter', { name: /^RAM/ });
    expect(screen.queryByRole('meter', { name: /^VRAM/ })).toBeNull();
  });

  it('renders nothing when metrics are unavailable', async () => {
    getSystemMetrics.mockRejectedValue(new Error('no ipc'));
    const { container } = renderBars();

    await vi.waitFor(() => expect(getSystemMetrics).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });
});
