---
title: Webhook cards
description:
  Set up a Webhook card to send an HTTP or HTTPS request from your EspDesktop display.
---

# Webhook

A Webhook card sends an HTTP or HTTPS request when you tap it. The display sends the request over its own network connection, so the card works without a paired computer or a running EspDesktop app.

Use Webhook cards for local automation platforms such as Jeedom, openHAB, Fibaro, or Node-RED. They also work with cloud webhook services such as IFTTT and Zapier when the panel can reach the service URL.

## Add a Webhook card

Open the display editor in your browser or through EspDesktop’s USB editor on Windows or macOS. On Windows, open **Display** in EspDesktop and select **Device** on the card for your USB-connected display. If **Webhook** is missing from the card picker, check for a display firmware update that includes Webhook support.

1. In **Layout**, open Home or the [subpage](/features/subpages) where you want the card. Select **+** in an empty slot and choose **Webhook**.
2. Expand **Webhook Settings**. Paste the full URL, including `http://` or `https://`, into **URL**.
3. Set **Type** to the method your service expects. **GET** is the default. You can also choose **POST**, **PUT**, **PATCH**, or **DELETE**.
4. Enter any required **Headers**. **POST**, **PUT**, and **PATCH** also offer a **Body** field.
5. Set a **Label** and choose an **Icon** so you can recognise the card on the touchscreen. Select **Save**.
6. Tap the card on the display, then check that the receiving service logged the request or ran the expected action.

## Common examples

### Jeedom Scenario

Jeedom scenarios and commands often use HTTP GET URLs. Paste the full Jeedom API URL into the **URL** field and leave **Type** set to **GET**.

For example, replace `YOUR_KEY` with your own key and `56` with your scenario ID.

```text
http://jeedom.local/core/api/jeeApi.php?apikey=YOUR_KEY&type=scenario&id=56&action=start
```

### IFTTT or Zapier

Set **Type** to **POST** and paste the webhook URL provided by your service. If it expects data, enter a JSON object in **Body**, such as `{"event":"desk_button"}`. The service determines which fields it accepts.

## Headers

Enter headers as `Name: value` pairs. Separate multiple headers with semicolons.

For example, if the service requires both a JSON content type and a bearer token, enter them on one line.

```text
Content-Type: application/json; Authorization: Bearer YOUR_TOKEN
```

If you leave out `Content-Type`, EspDesktop defaults to `application/json` for a body that starts with `{` or `[`, and `text/plain` for other non-empty bodies.

## If tapping the card has no effect

- Check that the display can reach the webhook service over its network. A USB connection lets you edit the card. The display still needs network access to send the request.
- Check the receiving service’s logs, then compare the card’s method, URL, headers, and body with what the service expects.
- If the editor says the card settings are too large, shorten the URL, headers, or body. The limit applies to the saved card as a whole.

## Keep credentials private

URLs, keys, and tokens saved in a Webhook card can appear in the display configuration and in [layout backups](/settings/backup). Remove them before sharing configuration files or screenshots. Use HTTPS where your service supports it.

Keep destructive actions behind local-only or private URLs where possible. Avoid using a public webhook URL for actions such as unlocking a door or opening a garage unless the receiving system adds its own protection.
