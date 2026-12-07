export interface MemoryUsage {
  usedBytes: number;
  totalBytes: number;
}

export interface SystemMetrics {
  ram: MemoryUsage;
  vram: MemoryUsage | null;
}
