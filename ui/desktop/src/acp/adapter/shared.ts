import type { ToolCall, ToolCallUpdate } from '@agentclientprotocol/sdk/unstable';
import type { TokenState } from '../../types/chat';
import type {
  InferenceMetadata,
  Message,
  NotificationEvent,
  OutputTokenLimitKind,
} from '../../types/message';

export type AcpChatStateChange =
  | { type: 'messages'; messages: Message[] }
  | { type: 'tokenState'; tokenState: Partial<TokenState> }
  | { type: 'progressMessage'; message: string | undefined }
  | {
      type: 'sessionInfo';
      name?: string;
      activeRunId?: string | null;
      orionMode?: string;
    }
  | { type: 'localSteerConfirmed'; messageId: string }
  | { type: 'notification'; notification: NotificationEvent };

export interface AdapterState {
  messages: Message[];
  localSteerTextByMessageId: Map<string, string>;
  toolCallStatesById: Map<string, ToolCallState>;
}

export type ToolCallState = Omit<ToolCallUpdate, '_meta'>;

export interface OrionMessageMeta {
  messageId?: string;
  created?: number;
  outputTokenLimitReached?: boolean;
  fallbackContent?: boolean;
  outputTokenLimitKind?: OutputTokenLimitKind;
  operationLogs?: string[];
  steer?: boolean;
  inference?: InferenceMetadata;
}

export interface ToolIdentity {
  toolName?: string;
  extensionName?: string;
}

export const DEFAULT_VISIBLE_MESSAGE_METADATA: Message['metadata'] = {
  userVisible: true,
  agentVisible: true,
};

export function messagesChange(state: AdapterState): AcpChatStateChange[] {
  // Pass the live array by reference: the store is the only consumer and it
  // clones on write (applyChatStateChanges). Cloning here as well made every
  // streamed chunk O(messages) twice, which turns session-load replay into
  // O(n^2) on large sessions.
  return [{ type: 'messages', messages: state.messages }];
}

export function cloneMessage(message: Message): Message {
  return {
    ...message,
    content: message.content.map((content) => ({ ...content })),
    metadata: { ...message.metadata },
  };
}

const OUTPUT_TOKEN_LIMIT_KINDS: readonly OutputTokenLimitKind[] = ['partial', 'empty', 'reasoning'];

export function getOrionMessageMeta(update: { _meta?: unknown }): OrionMessageMeta {
  if (!isRecord(update._meta)) {
    return {};
  }

  const orion = update._meta.orion;
  if (!isRecord(orion)) {
    return {};
  }

  const outputTokenLimitReached = orion.outputTokenLimitReached === true;
  const operationLogs = Array.isArray(orion.operationLogs)
    ? orion.operationLogs.filter((line): line is string => typeof line === 'string')
    : undefined;

  return {
    created: typeof orion.created === 'number' ? orion.created : undefined,
    messageId: typeof orion.messageId === 'string' ? orion.messageId : undefined,
    outputTokenLimitReached: outputTokenLimitReached ? true : undefined,
    fallbackContent: orion.fallbackContent === true ? true : undefined,
    outputTokenLimitKind: OUTPUT_TOKEN_LIMIT_KINDS.find((kind) => kind === orion.outputTokenLimitKind),
    operationLogs,
    steer: orion.steer === true ? true : undefined,
    inference: getInferenceMeta(orion.inference),
  };
}

function getInferenceMeta(inference: unknown): InferenceMetadata | undefined {
  if (
    !isRecord(inference) ||
    typeof inference.provider !== 'string' ||
    typeof inference.requestedModel !== 'string'
  ) {
    return undefined;
  }

  return {
    provider: inference.provider,
    requestedModel: inference.requestedModel,
    ...(typeof inference.resolvedModel === 'string'
      ? { resolvedModel: inference.resolvedModel }
      : {}),
  };
}

export function applyInferenceMeta(message: Message, orionMeta: OrionMessageMeta): void {
  if (message.role === 'assistant' && orionMeta.inference) {
    message.metadata.inference = orionMeta.inference;
  }
}

export function getOrionActiveRunId(update: { _meta?: unknown }): string | null | undefined {
  if (!isRecord(update._meta)) {
    return undefined;
  }

  const orion = update._meta.orion;
  if (!isRecord(orion) || !('activeRunId' in orion)) {
    return undefined;
  }

  return typeof orion.activeRunId === 'string' || orion.activeRunId === null
    ? orion.activeRunId
    : undefined;
}

export function getOrionQueuedSteer(update: { _meta?: unknown }): string | undefined {
  if (!isRecord(update._meta)) return undefined;
  const orion = update._meta.orion;
  if (!isRecord(orion) || !isRecord(orion.queuedSteer)) return undefined;
  return typeof orion.queuedSteer.messageId === 'string' ? orion.queuedSteer.messageId : undefined;
}

export function rawInputToArguments(rawInput: unknown): Record<string, unknown> {
  return isRecord(rawInput) ? rawInput : {};
}

export function toolIdentity(update: ToolCall | ToolCallUpdate): ToolIdentity {
  if (!isRecord(update._meta)) {
    return {};
  }

  const orion = update._meta.orion;
  if (!isRecord(orion) || !isRecord(orion.toolCall)) {
    return {};
  }

  return {
    toolName: typeof orion.toolCall.toolName === 'string' ? orion.toolCall.toolName : undefined,
    extensionName:
      typeof orion.toolCall.extensionName === 'string' ? orion.toolCall.extensionName : undefined,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
