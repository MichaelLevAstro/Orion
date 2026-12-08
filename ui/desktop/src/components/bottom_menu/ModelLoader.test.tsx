import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../i18n/test-utils';
import type {
  LmStudioLoadedModel,
  LmStudioMemoryEstimate,
  LmStudioModel,
} from '../../types/lmStudio';
import { ModelLoader } from './ModelLoader';

const providerApi = vi.hoisted(() => ({
  acpSaveProviderConfig: vi.fn(),
  acpRefreshProviderDetails: vi.fn(),
}));
vi.mock('../../acp/providers', () => providerApi);

const models: LmStudioModel[] = [
  {
    modelKey: 'qwen4-35b-a3b',
    displayName: 'Qwen4 35B A3B',
    sizeBytes: 1,
    maxContextLength: 1048576,
  },
];
const loadedModel: LmStudioLoadedModel = {
  identifier: 'qwen4-35b-a3b',
  modelKey: 'qwen4-35b-a3b',
  contextLength: 131072,
};

const api = {
  listLmStudioModels: vi.fn<() => Promise<LmStudioModel[]>>(),
  getLmStudioLoaded: vi.fn<() => Promise<LmStudioLoadedModel[]>>(),
  loadLmStudioModel: vi.fn<(options: unknown) => Promise<void>>(),
  unloadAllLmStudioModels: vi.fn<() => Promise<void>>(),
  autoLmStudioGpuOffload: vi.fn<(options: unknown) => Promise<string>>(),
  getLmStudioServerUrl: vi.fn<() => Promise<string | null>>(),
  estimateLmStudioMemory: vi.fn<(options: unknown) => Promise<LmStudioMemoryEstimate>>(),
};

const GB = 1024 ** 3;
const memoryEstimate: LmStudioMemoryEstimate = {
  gpuBytes: 23.4 * GB,
  ramBytes: 12.2 * GB,
  freeVramBytes: 21.6 * GB,
  freeRamBytes: 18.1 * GB,
};

function renderLoader() {
  return render(
    <IntlTestWrapper>
      <ModelLoader />
    </IntlTestWrapper>
  );
}

describe('ModelLoader', () => {
  beforeEach(() => {
    api.listLmStudioModels.mockResolvedValue(models);
    api.getLmStudioLoaded.mockResolvedValue([]);
    api.loadLmStudioModel.mockResolvedValue();
    api.unloadAllLmStudioModels.mockResolvedValue();
    api.autoLmStudioGpuOffload.mockResolvedValue('0.61');
    api.getLmStudioServerUrl.mockResolvedValue('http://127.0.0.1:1234');
    api.estimateLmStudioMemory.mockResolvedValue(memoryEstimate);
    providerApi.acpSaveProviderConfig.mockResolvedValue(undefined);
    providerApi.acpRefreshProviderDetails.mockResolvedValue(undefined);
    Object.assign(window.electron, api);
  });

  afterEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    Object.values(providerApi).forEach((mock) => mock.mockReset());
  });

  it('shows the loaded model on the trigger', async () => {
    api.getLmStudioLoaded.mockResolvedValue([loadedModel]);
    renderLoader();

    expect(await screen.findByRole('button', { name: /qwen4-35b-a3b/ })).toBeTruthy();
  });

  it('loads the selected model with the chosen settings', async () => {
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /No model loaded/ }));

    const load = await screen.findByRole('button', { name: 'Load' });
    await vi.waitFor(() => expect((load as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(load);

    await vi.waitFor(() =>
      expect(api.loadLmStudioModel).toHaveBeenCalledWith({
        modelKey: 'qwen4-35b-a3b',
        contextLength: 131072,
        gpu: '0.64',
        expertsOnCpu: 'off',
      })
    );
    await vi.waitFor(() =>
      expect(providerApi.acpSaveProviderConfig).toHaveBeenCalledWith('lmstudio', [
        { key: 'LMSTUDIO_HOST', value: 'http://127.0.0.1:1234' },
      ])
    );
    expect(providerApi.acpRefreshProviderDetails).toHaveBeenCalledWith('lmstudio');
  });

  it('unloads all models', async () => {
    api.getLmStudioLoaded.mockResolvedValue([loadedModel]);
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /qwen4-35b-a3b/ }));

    const unload = await screen.findByRole('button', { name: 'Unload all' });
    fireEvent.click(unload);

    await vi.waitFor(() => expect(api.unloadAllLmStudioModels).toHaveBeenCalled());
  });

  it('offers common context sizes up to the model maximum', async () => {
    api.listLmStudioModels.mockResolvedValue([{ ...models[0], maxContextLength: 32768 }]);
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /No model loaded/ }));

    const select = (await screen.findByDisplayValue('32K')) as HTMLSelectElement;
    const labels = Array.from(select.options).map((option) => option.textContent);
    expect(labels).toEqual(['4K', '8K', '16K', '32K']);
  });

  it('fills the GPU offload from the Auto calculation', async () => {
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /No model loaded/ }));

    const auto = await screen.findByRole('button', { name: 'Auto' });
    await vi.waitFor(() => expect((auto as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(auto);

    await vi.waitFor(() =>
      expect(api.autoLmStudioGpuOffload).toHaveBeenCalledWith({
        modelKey: 'qwen4-35b-a3b',
        contextLength: 131072,
      })
    );
    expect(await screen.findByDisplayValue('0.61')).toBeTruthy();
  });

  it('shows the memory the model needs next to what is free', async () => {
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /No model loaded/ }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Needs about 23.4 GB VRAM and 12.2 GB RAM');
    expect(status.textContent).toContain('Free now: 21.6 GB VRAM, 18.1 GB RAM');
    expect(api.estimateLmStudioMemory).toHaveBeenCalledWith({
      modelKey: 'qwen4-35b-a3b',
      contextLength: 131072,
      gpu: '0.64',
      expertsOnCpu: 'off',
    });
  });

  it('shows the error when loading fails', async () => {
    api.loadLmStudioModel.mockRejectedValue(new Error('not enough memory'));
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /No model loaded/ }));

    const load = await screen.findByRole('button', { name: 'Load' });
    await vi.waitFor(() => expect((load as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(load);

    expect((await screen.findByRole('alert')).textContent).toContain('not enough memory');
  });
});
