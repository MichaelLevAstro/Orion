# @aaif/orion-acp

Install and resolve the Orion executable through npm.

This package distributes the Orion CLI using platform-specific optional npm
dependencies. It does not contain or depend on the Orion ACP client.

## Installation

```bash
npm install @aaif/orion-acp
```

The matching `@aaif/orion-binary-*` package is installed automatically. Do not
install a platform package directly; `@aaif/orion-acp` provides the supported
`orion` command.

## Usage

Run the Orion CLI installed by the package:

```bash
npx orion acp
npx orion serve
```

The launcher forwards arguments and standard input, output, and error streams to
the native executable. It preserves the executable's exit status and forwards
termination signals.

Resolve the executable path programmatically:

```typescript
import { resolveOrionBinary } from "@aaif/orion-acp";

const binaryPath = resolveOrionBinary();
```

`resolveOrionBinary()` first uses `ORION_BINARY` when it is set. Otherwise, it
selects the package matching `process.platform` and `process.arch`. In both
cases it verifies that the executable exists and returns an absolute path.

Use the override to run a locally built or custom Orion executable:

```bash
ORION_BINARY=/path/to/orion npx orion acp
```

`ORION_BINARY` must point directly to a native Orion executable, not a
`node_modules/.bin/orion` command shim.

Supported platforms:

| Operating system | Architecture |
| ---------------- | ------------ |
| macOS            | ARM64        |
| macOS            | x64          |
| Linux            | ARM64        |
| Linux            | x64          |
| Windows          | x64          |

Package managers must install optional dependencies. If optional dependencies
are disabled, the resolver reports which platform package is missing.
