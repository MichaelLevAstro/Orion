import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../i18n/test-utils';
import type { StrataLoadOptions, StrataStatus } from '../../types/strata';
import { StrataLoader } from './StrataLoader';

const providerApi = vi.hoisted(() => ({
  acpSaveProviderConfig: vi.fn(),
  acpRefreshProviderDetails: vi.fn(),
}));
vi.mock('../../acp/providers', () => providerApi);

const changeModel = vi.hoisted(() => vi.fn());
vi.mock('../ModelAndProviderContext', () => ({
  useModelAndProvider: () => ({ changeModel }),
}));

const running: StrataStatus = {
  running: true,
  modelId: 'qwen4-35b-a3b-ultra',
  contextLength: 131072,
};
const stopped: StrataStatus = { running: false, modelId: null, contextLength: null };

const api = {
  getStrataStatus: vi.fn<() => Promise<StrataStatus>>(),
  isStrataCliFound: vi.fn<() => Promise<boolean>>(),
  findStrataModelFolder: vi.fn<() => Promise<string>>(),
  setStrataCommand: vi.fn<(cliPath: string) => Promise<void>>(),
  loadStrata: vi.fn<(options: StrataLoadOptions) => Promise<string>>(),
  unloadStrata: vi.fn<() => Promise<void>>(),
  cancelStrataLoad: vi.fn<() => Promise<boolean>>(),
};

function renderLoader(onModelChanged = vi.fn()) {
  render(
    <IntlTestWrapper>
      <StrataLoader sessionId="session-1" onModelChanged={onModelChanged} />
    </IntlTestWrapper>
  );
  return onModelChanged;
}

describe('StrataLoader', () => {
  beforeEach(() => {
    api.getStrataStatus.mockResolvedValue(stopped);
    api.isStrataCliFound.mockResolvedValue(true);
    api.findStrataModelFolder.mockResolvedValue('D:/StrataData');
    api.loadStrata.mockResolvedValue('http://127.0.0.1:8080');
    changeModel.mockResolvedValue(true);
    providerApi.acpSaveProviderConfig.mockResolvedValue(undefined);
    providerApi.acpRefreshProviderDetails.mockResolvedValue(undefined);
    localStorage.clear();
    Object.assign(window.electron, api);
  });

  afterEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    Object.values(providerApi).forEach((mock) => mock.mockReset());
    changeModel.mockReset();
  });

  it('starts Strata in the detected model folder and switches the chat to it', async () => {
    const onModelChanged = renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /Strata: off/ }));
    await screen.findByDisplayValue('D:/StrataData');

    api.getStrataStatus.mockResolvedValue(running);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));

    await vi.waitFor(() =>
      expect(api.loadStrata).toHaveBeenCalledWith({
        family: 'qwen4-35b-a3b',
        model: 'ultra',
        context: '128k',
        dataDir: 'D:/StrataData',
        vision: 'on',
      })
    );
    await vi.waitFor(() =>
      expect(changeModel).toHaveBeenCalledWith('session-1', {
        name: 'qwen4-35b-a3b-ultra',
        provider: 'strata',
        subtext: 'Strata (local)',
      })
    );
    expect(onModelChanged).toHaveBeenCalledWith({
      model: 'qwen4-35b-a3b-ultra',
      provider: 'strata',
    });
  });

  it('cancels a load in progress without showing an error', async () => {
    let rejectLoad: (error: Error) => void = () => undefined;
    api.loadStrata.mockReturnValue(
      new Promise<string>((_resolve, reject) => {
        rejectLoad = reject;
      })
    );
    api.cancelStrataLoad.mockImplementation(async () => {
      rejectLoad(new Error('Strata load cancelled'));
      return true;
    });
    renderLoader();
    fireEvent.click(await screen.findByRole('button', { name: /Strata: off/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await vi.waitFor(() => expect(api.cancelStrataLoad).toHaveBeenCalled());
    await screen.findByRole('button', { name: 'Start' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(changeModel).not.toHaveBeenCalled();
  });
});
