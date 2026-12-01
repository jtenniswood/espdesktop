---
title: Back Up and Restore an EspDesktop Configuration
description: Export an EspDesktop configuration to a backup file and import it after a reset or on a replacement display.
---

# Backup & restore

Export a backup before a firmware update or factory reset, or when you want to move your setup to a replacement display. The file includes your cards, layout, subpages and display settings such as colours, brightness, sleep schedules, language and time preferences.

<a href="/images/web-editor-backup.png"><picture><source type="image/avif" srcset="/images/web-editor-backup-480.avif 480w, /images/web-editor-backup-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/web-editor-backup.png" alt="Backup panel expanded between Device Name and Firmware, with Export and Import buttons" width="1292" height="771" loading="lazy"></picture></a>

## Export a backup

1. Open the display’s editor in the desktop app or enter the display’s local address in a browser. You can also export from a supported USB connection on [Windows](/windows#edit-card-images-over-usb) or [macOS](/macos#edit-card-images-over-usb).
2. In the **System** tab, find the **System** heading and open **Backup**.
3. Choose **Export** and keep the dated `.zip` file somewhere you can find it later. When image storage is available, the ZIP includes the Image Library and the cards’ image assignments. Keep the ZIP intact for restore.

If the editor cannot read the image library, retry once the display is connected. Choose a configuration-only backup if you want to save the layout immediately. Keep copies of your original pictures if you’ll need to re-upload them.

Keep the file private if your cards contain personal web addresses or other sensitive settings.

## Restore from a backup

1. Open the web editor for the display you want to restore. If it already has a setup you want to keep, export that setup first. Import replaces the display’s current layout with the saved one.
2. In the **System** tab, open **Backup** and click **Import**. Select the backup file.
3. If **Restore backup** appears, leave **Also restore panel name** unchecked to keep the display’s current name and address. Check the box to reuse the saved name. Click **Restore** to continue. If the name changes, reopen the editor at the address shown in the dialog after the display restarts.
4. Wait for the import to finish. Review any messages in the editor, then open **Layout** and check the card backgrounds on Home and your subpages. Open **Screen → Appearance → Image Library** to check the pictures and names.

On a replacement display or after a complete reset, [connect the display to Wi-Fi](/screens/4848s040#connect-the-display-to-wifi) before importing. Pair the [Windows app](/windows#pair-your-display) or [Mac app](/macos#pair-your-display) separately. Wi-Fi credentials, desktop app settings and pairings stay separate from the display backup.

## Restore to a different display or firmware version

When the destination has a different grid, EspDesktop rearranges cards to fit where it can. Check the restored layout and subpages, especially if the destination has fewer slots. Backups with pages nested inside other subpages require the same display model.

To restore a ZIP containing pictures, the destination needs [image storage](/features/image-storage). You can also import older `.json` configuration backups.

If the editor asks for newer firmware, [update the display](/settings/system#update-the-display-firmware) and try the import again. When returning to older firmware, use a backup made before the upgrade. Older cards may appear as unavailable on current EspDesktop firmware. You can replace or remove them in **Layout**.
