import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/app-bridge";
import type {
  McpUiAppResourceConfig,
  McpUiAppToolConfig,
} from "@modelcontextprotocol/ext-apps/server";
import type {
  BlobResourceContents,
  ReadResourceResult,
  TextResourceContents,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";

export const ORION_MCP_UI_EXTENSION_ID = "io.modelcontextprotocol/ui" as const;

export interface OrionMcpUiExtensionSettings {
  mimeTypes: string[];
}

export interface OrionMcpHostCapabilities {
  extensions: Record<string, OrionMcpUiExtensionSettings>;
}

export type OrionToolUiMetadata = Extract<
  McpUiAppToolConfig["_meta"],
  { ui: unknown }
>["ui"];

export type OrionToolMetadata = NonNullable<Tool["_meta"]> & {
  ui?: OrionToolUiMetadata;
  orion_extension?: string;
};

export type OrionSessionTool = Tool & {
  meta?: OrionToolMetadata;
  _meta?: OrionToolMetadata;
};

export type OrionTextResourceContents = TextResourceContents;

export type OrionBlobResourceContents = BlobResourceContents;

export type OrionResourceContents = TextResourceContents | BlobResourceContents;

export type OrionReadResourceResult = ReadResourceResult;

export type OrionResourceMetadata = NonNullable<
  Extract<NonNullable<McpUiAppResourceConfig["_meta"]>, { ui?: unknown }>["ui"]
>;

export interface OrionMcpAppToolPayload {
  toolName: string;
  extensionName: string;
  resourceUri: string;
  toolMeta?: OrionToolMetadata;
  resourceResult?: OrionReadResourceResult | null;
  readError?: string;
}

export interface OrionToolCallUpdateMeta {
  orion?: {
    mcpApp?: OrionMcpAppToolPayload;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export const DEFAULT_ORION_MCP_HOST_CAPABILITIES: OrionMcpHostCapabilities = {
  extensions: {
    [ORION_MCP_UI_EXTENSION_ID]: {
      mimeTypes: [RESOURCE_MIME_TYPE],
    },
  },
};
