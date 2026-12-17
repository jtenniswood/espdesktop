---
title: Track AI Usage on Your EspDesktop Touchscreen
description: See how much of your Codex, Claude, OpenCode Go, Cursor or Google Antigravity allowance remains. See Synthetic quota, OpenRouter key budget and DeepSeek balance on your display.
---

# Token Usage

The Token Usage card shows the percentage of your AI allowance remaining and, when available, a countdown to its next reset. Use one card per service. OpenCode Go can also show its weekly and monthly limits on separate cards.

## Connect a personal API key on Mac

Open **EspDesktop → Settings → Usage Providers**, choose **Connect**, and enter your personal API key.

| Personal key connection | Card reading |
| --- | --- |
| Synthetic | Remaining subscription quota and its next reset when reported |
| OpenCode Go | Weekly or monthly allowance. A key saved in EspDesktop takes precedence over the automatically detected OpenCode login. |
| OpenRouter | Remaining budget for the connected key, or the key's total spend if it has no budget |
| DeepSeek | Prepaid account balance in the currency reported by DeepSeek |

EspDesktop stores the keys in macOS Keychain. The paired display receives usage readings. Use **Usage Providers → Manage** to test, replace, or remove a key.

## Add a card

1. Pair your display with EspDesktop for Mac or Windows. Use a companion app and display firmware that both support Token Usage.
2. Set up the service on the computer running EspDesktop using the instructions below. On Windows, install and sign in to the provider tools in your Windows account.
3. In the display editor, select an empty tile on **Home** or in a subpage, then choose **Token Usage** from the card picker.
4. Choose a **Service**. For OpenCode Go, set **Time period** to **Weekly** or **Monthly**. Weekly is the default. Select **Save**.

On macOS, new app subpages for ChatGPT, Claude, Cursor, OpenCode, and Antigravity already include Token Usage just after **Back**. For an existing app subpage, open **App Subpage** in the app card’s settings, choose **Add Token Usage**, and save. If the layout has no room before its shortcuts, add the card in an empty tile in the subpage editor.

## Set up your service

| Service | Allowance shown | Sign-in |
| --- | --- | --- |
| ChatGPT (Codex) | Weekly Codex allowance | Install the [Codex CLI](https://github.com/openai/codex) and sign in with ChatGPT. Use a native Codex CLI installation on Windows. |
| Claude | Weekly Claude Code allowance across all models | Install [Claude Code](https://code.claude.com/docs/en/setup) and sign in with a Claude subscription that shows a weekly limit in `/usage`. API-key sessions do not have a subscription allowance. |
| OpenCode Go | Weekly or monthly Go allowance | Run `/connect` in OpenCode, select **OpenCode Go**, and sign in with your Go API key. |
| Cursor | Monthly personal allowance or weekly shared X Subscription allowance, depending on your plan | Sign in to the Cursor CLI using the steps below. |
| Google Antigravity (Gemini) | Weekly Gemini model group allowance | Install the [Antigravity CLI](https://antigravity.google/docs/getting-started?tab=cli), run `agy`, and sign in with Google. |

For Cursor, run `AGENT_CLI_CREDENTIAL_STORE=file agent login` on macOS. On Windows, run `agent login` with the CLI’s default file-based credential storage. EspDesktop reads the saved login in `.cursor/auth.json` in your user folder. If the login expires, sign in again.

## If a reading is missing or out of date

- **Unavailable** means the display has no reading for that limit. Check that EspDesktop is running, the display is connected, and the provider tool is signed in on the same computer. For OpenCode Go, also check that the card is set to the intended time period.
- **Last known** means the display is showing an older reading. This can happen after a disconnect, a missed refresh, or when the reset time has passed. Reconnect the display or check your provider sign-in.
- A percentage without a countdown means the reading is current and the reset time is unavailable.

EspDesktop refreshes the services used by connected displays independently, even while the provider desktop apps are closed. EspDesktop uses your saved sign-in on the paired computer to read your allowance. It sends the allowance and reset time to the display.
