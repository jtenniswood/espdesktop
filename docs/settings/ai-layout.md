---
title: Arrange your EspDesktop layout with AI
description: Connect a local MCP client to read your home-screen layout and propose moves or resizes for you to review.
---

# Arrange your layout with AI

A local assistant can read the names, types, and positions of cards on your EspDesktop home screen and propose moves or resizes. You approve and apply each proposal in the display’s web editor.

## Connect the assistant

1. Open the display’s web editor using its local network address. Under **System → MCP Server**, turn on **Allow AI layout access**.
2. Open **Setup prompt**, copy it, and paste it into your local assistant. For manual setup, open **Manual setup**, copy **Server URL**, and add it as a **Streamable HTTP** MCP server named `espdesktop`.
3. Ask the assistant to list the cards on your home screen. If your 4-inch S3 drops the connection, close the editor tab and try again.

Use a client that runs on a computer that can reach the display over your local network. If the panel requires web sign-in, use a client or local proxy that supports the panel’s HTTP Digest sign-in.

## Set up your client manually

Use the exact **Server URL** copied from your display. Run the client locally on a computer that can reach that address.

::: details Codex in the ChatGPT desktop app, CLI or IDE

In the ChatGPT desktop app, open **Settings → MCP servers → Add server**. Name the server `espdesktop`, choose **Streamable HTTP**, paste the URL, then save and select **Restart**.

For the Codex CLI or IDE extension, add this to your personal `~/.codex/config.toml` and replace `PASTE_DISPLAY_URL_HERE` with the copied URL.

```toml
[mcp_servers.espdesktop]
url = "PASTE_DISPLAY_URL_HERE"
```

Use `/mcp` to check the connection. [Codex MCP setup](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

:::

::: details Claude Code

Replace `PASTE_DISPLAY_URL_HERE` with the copied URL, then run this in your terminal.

```sh
claude mcp add --transport http espdesktop "PASTE_DISPLAY_URL_HERE"
```

Use `/mcp` in Claude Code to check the connection. [Claude Code MCP setup](https://code.claude.com/docs/en/mcp)

:::

::: details GitHub Copilot in VS Code

Run **MCP: Add Server** from the Command Palette. Choose **HTTP**, paste the URL, enter `espdesktop` as the server ID, and save it to your user settings. [VS Code MCP setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers)

:::

::: details Cursor

In your personal `~/.cursor/mcp.json`, add an `espdesktop` entry under `mcpServers` with `url` set to the copied address. [Cursor MCP setup](https://cursor.com/guides/coding-agent-mcp)

:::

::: details Google Antigravity

In your Antigravity MCP configuration, add an `espdesktop` entry under `mcpServers` with `serverUrl` set to the copied address. [Antigravity MCP setup](https://antigravity.google/docs/mcp/)

:::

## Review a draft

Ask for a specific change, such as “Move the Calendar card to cell 3” or “Make the Music card two cells wide.” Open the returned review link, check the proposed placements, and choose **Apply layout**. To add a new card or change what it does, use the usual layout editor.

On displays with fewer cells in portrait, applying a draft can also move cards in landscape. Hidden cards are kept.

A review link expires after 15 minutes, when the saved layout changes, or when you switch off **Allow AI layout access**. The setting starts off, remembers your choice across reboots, and stays with the display when you restore a layout backup.
