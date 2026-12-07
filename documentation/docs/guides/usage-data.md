---
title: Anonymous Usage Data
sidebar_label: Usage Data
sidebar_position: 66
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import { PanelLeft } from 'lucide-react';

On first use, orion asks for permission to collect anonymous usage data to help improve the product. You can change this setting at any time.

## Usage data collected

To respect your privacy, orion collects only anonymous usage metrics when you opt in. If enabled, the following data is collected:

- Operating system, version, and architecture
- orion version and install method
- Provider and model used
- Extensions and tool usage counts (names only)
- Session metrics (duration, interaction count, token usage)
- Error types (e.g., "rate_limit", "auth" - no details)

Collected usage data doesn't include your conversations, code, tool arguments, error messages, or any personal data.

:::info Provider Data Handling
Depending on the [LLMs](/docs/getting-started/providers) you use with orion, your conversations, prompts, and information accessed by orion might be sent to the provider and subject to their data retention and privacy policies.
:::

## Change Your Preference

To change your usage data collection preference:

<Tabs groupId="interface">
  <TabItem value="ui" label="orion Desktop" default>
    1. Click the <PanelLeft className="inline" size={16} /> button in the top-left to open the sidebar
    2. Click `Settings` in the sidebar
    3. Click the `App` tab
    4. In the `Privacy` section, toggle `Anonymous usage data` on or off
  </TabItem>
  <TabItem value="cli" label="orion CLI">
    Use the arrow keys to move through the options and press `Enter` to select. A solid dot shows your current selection.
    1. Run `orion configure`
    2. Choose `orion settings`
    3. Choose `Telemetry`
    4. Your current telemetry status is shown. Select `Yes` to enable anonymous usage data collection or `No` to disable it.
    
    ```sh
    ┌   orion-configure 
    │
    ◇  What would you like to configure?
    │  orion settings 
    │
    ◇  What setting would you like to configure?
    │  Telemetry 
    │
    ●  Current telemetry status: Disabled
    │  
    ◇  Share anonymous usage data to help improve orion?
    │  Yes 
    │
    └  Telemetry enabled - thank you for helping improve orion!
    └  Configuration saved successfully to /Users/julesv/.config/orion/config.yaml
    ```
  </TabItem>
</Tabs>

You can also set the `ORION_TELEMETRY_ENABLED` variable directly in your [`config.yaml` file](/docs/guides/config-files), or use it as an [environment variable](/docs/guides/environment-variables#security-and-privacy) to set telemetry status for a given session.