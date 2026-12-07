# @aaif/orion-acp-client

TypeScript client library for communicating with Orion over an existing Agent
Client Protocol (ACP) transport.

This package provides:

- TypeScript types and Zod validators for Orion ACP extension methods
- `OrionExtClient` for calling Orion extension methods
- Client capability definitions and MCP Apps helpers

It does not install, resolve, or start the Orion executable. Applications own
the transport and process lifecycle.

## Installation

```bash
npm install @aaif/orion-acp-client @agentclientprotocol/sdk
```

## Usage

Compose the Orion extension client with the standard ACP SDK:

```typescript
import {
  client as createAcpClient,
  methods,
  PROTOCOL_VERSION,
  type Stream,
} from "@agentclientprotocol/sdk/unstable";
import { OrionExtClient } from "@aaif/orion-acp-client";

async function connectToOrion(stream: Stream) {
  const app = createAcpClient({ name: "my-product" });
  const connection = app.connect(stream);
  const orion = new OrionExtClient(connection.agent);

  await connection.agent.request(methods.agent.initialize, {
    protocolVersion: PROTOCOL_VERSION,
    clientInfo: {
      name: "my-product",
      version: "1.0.0",
    },
    clientCapabilities: {},
  });

  return { connection, orion };
}
```

The application creates and owns the `stream`, including its connection and
process lifecycle. Call `connection.close()` when the application no longer
needs the connection.

## Development

From `ui/orion-acp-client`:

```bash
pnpm run build
```

The generated TypeScript types come from the Rust schemas in `crates/orion`.
