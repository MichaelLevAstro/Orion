---
title: Set up orion in Zed
sidebar_position: 10
displayed_sidebar: tutorialSidebar
description: See how Zed installs and configures orion as an ACP agent.
---

# Set up orion in Zed

Zed can run orion as an ACP agent. Install orion from the ACP Registry for the
simplest setup, or configure it manually to use your own orion binary and
environment overrides.

## Install orion from the ACP Registry

Zed has built-in ACP Registry support, so it can download and run orion for you
without manual configuration.

1. Open Zed
2. Open Agent Settings
3. Click `Add Agent`, then choose `Install from Registry`
4. Select `orion`

A registry-installed orion runs the same `orion acp` server and reads your
existing orion configuration, so your providers, models, and extensions carry
over. Zed keeps the installed version up to date for you.

## Configure orion manually

Use a custom agent if you want to run your own orion binary, such as a local
development build, or pass environment overrides.

### Prerequisites

Ensure you have both Zed and the orion CLI installed:

- **Zed**: Download from [zed.dev](https://zed.dev/)
- **orion CLI**: Follow the [installation guide](/docs/getting-started/installation)

Verify orion is installed:

```bash
orion --version
```

### Add orion to your Zed settings

1. Open Zed
2. Open Agent Settings, click `Add Agent`, then choose `Add Custom Agent`. Zed
   scaffolds an `agent_servers` entry and opens your settings file
3. Edit the entry so it runs orion:

```json
{
  "agent_servers": {
    "orion": {
      "type": "custom",
      "command": "orion",
      "args": ["acp"]
    }
  }
}
```

You can now interact with orion directly in Zed. ACP sessions use the extensions
enabled in your orion configuration, so their tools are also available in Zed.

## Override the provider and model

By default, orion uses the provider and model defined in your
[configuration file](/docs/guides/config-files). Override them for a specific
agent configuration with the `ORION_PROVIDER` and `ORION_MODEL` environment
variables.

This example configures two orion agents with different model settings:

```json
{
  "agent_servers": {
    "orion": {
      "type": "custom",
      "command": "orion",
      "args": ["acp"]
    },
    "orion (GPT-4o)": {
      "type": "custom",
      "command": "orion",
      "args": ["acp"],
      "env": {
        "ORION_PROVIDER": "openai",
        "ORION_MODEL": "gpt-4o"
      }
    }
  }
}
```

## Use Zed MCP servers with orion

MCP servers in Zed's `context_servers` configuration are automatically
available to orion. This lets native Zed features and the orion agent use the
same MCP servers.

```json
{
  "context_servers": {
    "filesystem": {
      "command": "npx",
      "args": [
        "-y",
        "@modelcontextprotocol/server-filesystem",
        "/path/to/allowed/dir"
      ]
    }
  },
  "agent_servers": {
    "orion": {
      "type": "custom",
      "command": "orion",
      "args": ["acp"]
    }
  }
}
```

All MCP servers in `context_servers` are available to orion when they use stdio
(command-based) or HTTP transports. orion does not support servers using the
deprecated SSE transport.

If a server in `context_servers` has the same name as an orion extension, orion
uses its own [configuration](/docs/guides/config-files).
