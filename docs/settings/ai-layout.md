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

## Review a draft

Ask for a specific change, such as “Move the Calendar card to cell 3” or “Make the Music card two cells wide.” Open the returned review link, check the proposed placements, and choose **Apply layout**. To add a new card or change what it does, use the usual layout editor.

On displays with fewer cells in portrait, applying a draft can also move cards in landscape. Hidden cards are kept.

A review link expires after 15 minutes, when the saved layout changes, or when you switch off **Allow AI layout access**. The setting starts off, remembers your choice across reboots, and stays with the display when you restore a layout backup.
