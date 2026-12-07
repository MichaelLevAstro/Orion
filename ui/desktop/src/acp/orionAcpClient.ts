import {
  client,
  methods,
  type ClientConnection,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
  type Stream,
} from '@agentclientprotocol/sdk/unstable';
import {
  ORION_EXT_AGENT_REQUESTS,
  ORION_EXT_NOTIFICATIONS,
  OrionExtClient,
  type OrionSessionNotification_unstable,
  type ProviderDeviceCodeNotification_unstable,
  type RecipeParamsResponse_unstable,
  type RequestRecipeParams_unstable,
  zOrionSessionNotification_unstable,
  zProviderDeviceCodeNotification_unstable,
  zRequestRecipeParams_unstable,
} from '@aaif/orion-acp-client';

const [orionSessionUpdate, providerDeviceCode] = ORION_EXT_NOTIFICATIONS;
const [orionRecipeParamsRequest] = ORION_EXT_AGENT_REQUESTS;

export type OrionAcpCallbacks = {
  requestPermission: (request: RequestPermissionRequest) => Promise<RequestPermissionResponse>;
  sessionUpdate: (notification: SessionNotification) => Promise<void>;
  createElicitation: (request: CreateElicitationRequest) => Promise<CreateElicitationResponse>;
  unstable_sessionRecipeRequestParams: (
    request: RequestRecipeParams_unstable
  ) => Promise<RecipeParamsResponse_unstable>;
  unstable_sessionUpdate: (notification: OrionSessionNotification_unstable) => Promise<void>;
  unstable_providerDeviceCode: (
    notification: ProviderDeviceCodeNotification_unstable
  ) => Promise<void>;
};

export type OrionAcpClient = {
  connection: ClientConnection;
  orion: OrionExtClient;
};

export function connectOrionAcpClient(
  stream: Stream,
  callbacks: OrionAcpCallbacks
): OrionAcpClient {
  const app = client({ name: 'orion' })
    .onRequest(methods.client.session.requestPermission, (context) =>
      callbacks.requestPermission(context.params)
    )
    .onNotification(methods.client.session.update, (context) =>
      callbacks.sessionUpdate(context.params)
    )
    .onRequest(methods.client.elicitation.create, (context) =>
      callbacks.createElicitation(context.params)
    )
    .onRequest(orionRecipeParamsRequest.method, zRequestRecipeParams_unstable, (context) =>
      callbacks.unstable_sessionRecipeRequestParams(context.params)
    )
    .onNotification(orionSessionUpdate.method, zOrionSessionNotification_unstable, (context) =>
      callbacks.unstable_sessionUpdate(context.params)
    )
    .onNotification(
      providerDeviceCode.method,
      zProviderDeviceCodeNotification_unstable,
      (context) => callbacks.unstable_providerDeviceCode(context.params)
    );

  const connection = app.connect(stream);
  const orion = new OrionExtClient(connection.agent);

  return { connection, orion };
}
