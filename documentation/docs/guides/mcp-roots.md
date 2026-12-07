---
sidebar_position: 56
title: MCP Roots
sidebar_label: MCP Roots
description: How orion shares your working directory with roots-aware MCP extensions
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import { PanelLeft } from 'lucide-react';

MCP Roots lets orion share your session working directory with roots-aware MCP extensions.

This helps extensions understand which folder to use as the active workspace for the current session.

:::info
[MCP Roots](https://modelcontextprotocol.io/specification/2025-06-18/client/roots) is a feature in the Model Context Protocol. orion automatically enables it for MCP extensions that support roots.
:::

## How MCP Roots Works

When orion connects to an MCP extension, it advertises roots support during MCP initialization.

An extension that supports roots can then:

- Request the current root list from orion
- Treat that root as the active workspace boundary
- React if the root changes during the session

In orion, the root list currently contains one entry:

- Your current session working directory

If you change the session working directory, orion updates the root and notifies connected extensions automatically.

## Using MCP Roots

There is no separate "Roots" settings screen in orion. MCP Roots follows the working directory you are already using for the session.

<Tabs groupId="interface">
  <TabItem value="ui" label="orion Desktop" default>

  In orion Desktop, the current working directory appears at the bottom of the chat window.

  1. Click the directory display to choose a different folder
  2. orion updates the session working directory
  3. Connected roots-aware extensions receive the updated root automatically

  To change directories:

  1. Click the <PanelLeft className="inline" size={16} /> button if needed and open a session
  2. Use the directory control shown at the bottom of the chat window
  3. Pick the folder you want orion and your extensions to work in

  </TabItem>
  <TabItem value="cli" label="orion CLI">

  In orion CLI, the session root follows the directory where you launch orion.

  - Start orion from the project folder you want to work in
  - When resuming a session, orion may prompt you to switch back to that session's original working directory

  This means roots-aware extensions see the same workspace directory that orion is already using in the CLI.

  </TabItem>
</Tabs>

## What Extensions Use It For

MCP Roots is useful for extensions that need to work with local files or understand your project structure.

Without roots, an extension may need to guess which folder you mean or rely on custom configuration. With roots, orion can tell the extension which directory is currently in scope for the session.

For example, an extension can use roots to:

- Discover the active project directory
- Scope file operations to your current workspace
- Avoid guessing which repository or folder you meant
- Update its behavior when you switch to a different project

## Current Limitations

orion currently exposes a single root per session rather than a multi-folder workspace. For most workflows, this maps cleanly to how orion already works: one active project directory at a time.

If you want an extension to work in a different location, change the session working directory first.

## For Extension Developers

If you're building an MCP extension for orion, support for roots allows your extension to discover the active workspace directory in a standard way instead of relying on custom configuration.

For protocol details, see the [MCP Roots specification](https://modelcontextprotocol.io/specification/2025-06-18/client/roots).
