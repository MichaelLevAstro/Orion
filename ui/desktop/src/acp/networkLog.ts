import { getAcpClient } from './acpConnection';
import type { NetworkEntry, NetworkLogSnapshot } from '../types/networkLog';

export async function readBackendNetworkLog(
  sinceRev: number,
  clear = false
): Promise<NetworkLogSnapshot> {
  const client = await getAcpClient();
  const response = await client.orion.networkList_unstable({ sinceRev, clear });
  return {
    entries: response.entries.map((entry) => ({
      ...(entry as Omit<NetworkEntry, 'origin'>),
      origin: 'backend' as const,
    })),
    latestRev: response.latestRev,
  };
}
