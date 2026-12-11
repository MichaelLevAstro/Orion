export type StrataVision = 'on' | 'off';

export interface StrataLoadOptions {
  family: string;
  model: string;
  context: string;
  dataDir: string;
  vision: StrataVision;
}

export interface StrataStatus {
  running: boolean;
  modelId: string | null;
  contextLength: number | null;
}
