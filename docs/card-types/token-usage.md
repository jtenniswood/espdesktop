---
title: Track AI Usage on Your EspDesktop Touchscreen
description: See how much of your Codex, Claude, OpenCode Go, Cursor or Google Antigravity allowance remains and when it resets.
---

# Token Usage

Show a weekly or monthly allowance on a paired display. Each card shows one service, the percentage remaining, and the time until its next reset. Add a card for each service to see multiple services.

1. Pair the display with the EspDesktop app for Mac or Windows.
2. For ChatGPT (Codex), install the [official Codex CLI](https://github.com/openai/codex) and sign in with ChatGPT. On Windows, use a native CLI installation in your Windows account.
3. For Claude, install Claude Code and sign in with your Claude subscription. Your weekly plan limit must be visible in Claude Code’s `/usage` panel. API-key sessions do not include a subscription allowance.
4. For OpenCode Go, run `/connect` in OpenCode, select **OpenCode Go**, and enter your Go API key. EspDesktop uses your saved OpenCode login to read the account’s current Go limits directly from OpenCode. Select **Weekly** or **Monthly** under **Time period** on the card. Existing cards use Weekly. The card shows percentage remaining and the reset countdown for the chosen limit. The key stays on the computer and is sent only to OpenCode’s usage endpoint.
5. For Cursor, install the [Cursor CLI](https://prod.cursor.com/docs/cli/installation) and sign in with your Cursor account. On macOS, run `AGENT_CLI_CREDENTIAL_STORE=file agent login`. On Windows, run `agent login` with the CLI’s default file-based credential storage. EspDesktop reads the file-backed CLI login in `.cursor/auth.json` in your user folder and queries Cursor’s dashboard directly for the personal included allowance and its reset. This is monthly on legacy personal plans and weekly on accounts with the shared X Subscription allowance. If the saved login expires, repeat the login.
6. For Google Antigravity, install the [Antigravity CLI](https://antigravity.google/docs/getting-started?tab=cli), run `agy`, and sign in to your Google account. Choose **Google Antigravity (Gemini)** on the card to show the Gemini model group’s weekly allowance. EspDesktop reads the CLI’s built-in quota report in the background.
7. In the panel’s web editor, add **Token Usage**, select a service, and apply the layout.

EspDesktop automatically refreshes the services used by the layouts of connected displays. Each service refreshes independently. The provider apps can be closed. EspDesktop must be running on the paired computer. The paired display receives the allowance readings and reset times. Provider credentials stay on that computer and are used by the relevant provider tools or requests. The panel shows **Last known** when it can no longer confirm a reading, for example after a disconnect or when the reset time has passed. A fresh reading with an unknown reset shows the percentage alone. The card shows **Unavailable** when there is no reading for the selected limit.

On macOS, new ChatGPT, Claude, Cursor, OpenCode, and Antigravity app subpages list Token Usage as included and place the card just after Back. To add it to an existing page, open the app card’s settings, choose **Add Token Usage**, and save. If the layout has no room before its shortcuts, you can add or move the card in the subpage editor.

On Windows, add Token Usage from the card picker. You can place it on the home grid or in a subpage.
