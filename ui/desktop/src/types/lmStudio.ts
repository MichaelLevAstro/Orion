export interface LmStudioModel {
  modelKey: string;
  displayName: string;
  sizeBytes: number;
  maxContextLength: number;
}

export interface LmStudioLoadedModel {
  identifier: string;
  modelKey: string;
  contextLength: number | null;
}

export interface LmStudioAutoGpuOptions {
  modelKey: string;
  contextLength: number;
}

export interface LmStudioLoadOptions {
  modelKey: string;
  contextLength: number;
  gpu: string;
  expertsOnCpu: string;
}

export interface LmStudioMemoryEstimate {
  gpuBytes: number;
  ramBytes: number;
  freeVramBytes: number | null;
  freeRamBytes: number;
}
