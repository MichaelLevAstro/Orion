export interface StrataLoadOptions {
  family: string;
  model: string;
  context: string;
  dataDir: string;
}

export interface StrataStatus {
  running: boolean;
  modelId: string | null;
  contextLength: number | null;
}
