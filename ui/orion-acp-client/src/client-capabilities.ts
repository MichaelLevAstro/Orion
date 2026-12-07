import type { OrionMcpHostCapabilities } from "./mcp-apps.js";

export interface OrionClientCapabilitiesMeta {
  orion?: {
    mcpHostCapabilities?: OrionMcpHostCapabilities;
    customNotifications?: boolean;
  };
}
