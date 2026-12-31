import { COLOR_SWATCH_STYLES } from "../components/color_swatches";
import { WEB_UI_COLORS } from "../state/ui_tokens";
import { previewThemeCss } from "../state/preview_theme";

export function createWebStyles(dragAnimation: boolean): string {
    return ":root{" +
        "--bg:#1b1b1f;--surface:#202127;--surface2:#2e2e32;--border:#3c3f44;" +
        "--text:#dfdfd6;--text2:#98989f;--text3:#6a6a71;--accent:#5c73e7;--accent-hover:#a8b1ff;" +
        "--screen-primary:#" + WEB_UI_COLORS.primary + ";--screen-secondary:#" + WEB_UI_COLORS.secondary + ";" +
        "--screen-tertiary:#" + WEB_UI_COLORS.tertiary + ";" +
        "--accent-soft:rgba(100,108,255,.16);--success:#30a46c;--danger:#f14158;" +
        "--radius:12px;--action-r:9999px;--gap:16px;" +
        "--text-xs:.75rem;--text-sm:.8rem;--text-md:.875rem;--text-lg:1rem;--text-xl:1.2rem;" +
        "--shadow-1:0 1px 2px rgba(0,0,0,.2),0 1px 2px rgba(0,0,0,.24);" +
        "--shadow-2:0 3px 12px rgba(0,0,0,.28),0 1px 4px rgba(0,0,0,.2);" +
        "--shadow-3:0 12px 32px rgba(0,0,0,.35),0 2px 6px rgba(0,0,0,.24)}" +
        "#sp-app{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;" +
        "color:var(--text);max-width:1080px;margin:0 auto;-webkit-font-smoothing:antialiased;" +
        "font-optical-sizing:auto}" +
        "body{background:var(--bg);margin:0}" +
        "esp-app{display:none !important}" +
        ".sp-header{display:flex;align-items:center;background:var(--bg);" +
        "border-bottom:1px solid var(--border);position:sticky;top:0;z-index:100;height:56px;padding:0 20px}" +
        ".sp-brand{font-size:var(--text-lg);font-weight:600;color:var(--text);margin-right:auto;" +
        "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:-.01em}" +
        ".sp-identity-dialog{font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:.875rem;line-height:1.5;max-width:32rem;width:calc(100% - 3rem);box-sizing:border-box;border:1px solid var(--border);border-radius:12px;padding:1.5rem;background:var(--bg);color:var(--text)}.sp-identity-dialog::backdrop{background:#0008}.sp-identity-dialog a{color:var(--accent);overflow-wrap:anywhere}.sp-identity-dialog button{margin:1rem .5rem 0 0}[hidden]{display:none!important}" +
        ".sp-brand-name{font-weight:400;color:var(--text2);margin-inline-start:.25em}" +
        ".sp-nav{display:flex;align-items:center;height:100%}" +
        ".sp-tab{padding:0 16px;height:100%;display:flex;align-items:center;color:var(--text2);cursor:pointer;" +
        "font-size:var(--text-md);font-weight:500;border-bottom:2px solid transparent;text-decoration:none;transition:color .2s}" +
        ".sp-tab:hover{color:var(--text)}" +
        ".sp-tab.active{color:var(--accent);border-bottom-color:var(--accent)}" +
        ".sp-tab-docs{position:relative;gap:6px;margin-left:8px;padding-left:24px}" +
        ".sp-tab-docs::before{content:'';position:absolute;left:0;top:12px;bottom:12px;width:1px;background:var(--border)}" +
        ".sp-tab-docs .mdi{font-size:16px;line-height:1;opacity:.7}" +
        ".sp-page{display:none}.sp-page.active{display:block}" +
        ".sp-settings-modal.sp-first-run{position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(640px,calc(100% - 48px));height:min(680px,calc(100dvh - 48px));max-width:none;max-height:none;padding:32px;color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
        ".sp-first-run[open]{display:flex;flex-direction:column;overflow:hidden}.sp-first-run>h1,.sp-first-run>p,.sp-setup-footer{flex-shrink:0}" +
        ".sp-first-run::backdrop{background:#0008;backdrop-filter:blur(4px)}.sp-first-run .sp-settings-close{top:20px;right:20px}" +
        ".sp-setup-step{margin:0 44px 10px 0;color:var(--text2);font-size:var(--text-sm);font-weight:600}.sp-setup-title{margin:0 44px 8px 0;font-size:1.75rem;line-height:1.15;letter-spacing:-.025em}.sp-setup-description{margin:0;color:var(--text2);font-size:var(--text-md);line-height:1.5}" +
        ".sp-setup-title:focus{outline:none}" +
        ".sp-setup-content{margin:24px 0;overflow:auto;min-height:0;flex:1 1 auto}.sp-setup-apps{display:flex;flex-direction:column}" +
        ".sp-settings-modal.sp-first-run.sp-first-run-connection{width:min(544px,calc(100% - 48px));height:max-content;max-height:calc(100dvh - 48px)}" +
        ".sp-first-run-connection .sp-setup-content{display:grid;gap:14px;align-content:start;margin:20px -3px;padding:3px}" +
        ".sp-setup-pairing-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}" +
        ".sp-setup-pairing-actions .sp-action-btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:8px 12px;box-sizing:border-box;text-decoration:none;text-align:center;line-height:1.25;font-weight:600}" +
        ".sp-setup-pairing-actions .sp-action-btn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}" +
        ".sp-setup-pairing-actions .mdi{font-size:18px;line-height:1;flex-shrink:0}" +
        ".sp-setup-connection{padding:14px 16px;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface)}" +
        ".sp-setup-connection .sp-companion-status{margin:0;line-height:1.45}" +
        ".sp-setup-connection-status{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px}.sp-setup-connection-status .sp-action-btn{min-height:44px;padding:8px 12px}" +
        ".sp-first-run-connection .sp-setup-footer{border-top:1px solid var(--border);padding-top:16px}" +
        "@media(max-width:480px){.sp-settings-modal.sp-first-run.sp-first-run-connection{width:calc(100% - 24px);max-height:calc(100dvh - 24px);border-radius:var(--radius)}.sp-setup-pairing-actions{grid-template-columns:1fr}.sp-setup-connection{padding:12px}}" +
        ".sp-setup-search{position:relative;margin:3px 3px 14px;flex-shrink:0}.sp-setup-search .sp-input{padding-inline-start:36px}.sp-setup-search .mdi{position:absolute;inset-inline-start:12px;top:50%;transform:translateY(-50%);font-size:18px;line-height:1;color:var(--text2);pointer-events:none}.sp-setup-count{margin:0 0 12px;font-size:var(--text-sm);font-weight:600;color:var(--text2)}" +
        ".sp-first-run .sp-setup-list{min-height:0;overflow:auto;margin:0}.sp-setup-list .sp-light-tab-row{grid-template-columns:minmax(0,1fr) auto;margin:0}" +
        ".sp-setup-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:3px 3px 18px}.sp-setup-mode{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-content:start;min-height:144px;padding:16px;box-sizing:border-box;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);cursor:pointer}" +
        ".sp-setup-mode input{grid-column:2;grid-row:1;margin:2px 0 0;accent-color:var(--accent);width:16px;height:16px}.sp-setup-mode-copy{grid-column:1;grid-row:1;display:grid;gap:8px}.sp-setup-mode-description{color:var(--text2);font-size:var(--text-md);line-height:1.45}" +
        ".sp-setup-opening-modes{grid-template-columns:1fr}.sp-setup-opening-modes .sp-setup-mode{min-height:0}.sp-setup-mode:has(input:checked){border-color:var(--accent);background:var(--accent-soft)}.sp-setup-mode:has(input:focus-visible){outline:2px solid var(--accent);outline-offset:2px}.sp-setup-mode:has(input:disabled){opacity:.55;cursor:default}" +
        "@media(max-width:600px){.sp-settings-modal.sp-first-run{width:100%;height:100dvh;padding:24px 16px 16px}.sp-first-run .sp-settings-close{top:12px;right:12px}.sp-setup-title{font-size:1.5rem}.sp-setup-modes{grid-template-columns:1fr}.sp-setup-mode{min-height:100px}}" +
        ".sp-first-run .sp-toggle-row:has(input:disabled){opacity:.55}.sp-first-run .sp-toggle input:focus-visible+.sp-toggle-track{outline:2px solid var(--accent);outline-offset:2px}" +
        ".sp-first-run .sp-action-btn:disabled,.sp-first-run .sp-settings-close:disabled{opacity:.55;cursor:default}.sp-first-run .sp-setup-footer{flex-wrap:wrap;margin-top:0}.sp-setup-error{color:var(--danger)}" +
        ".sp-connector-status{display:flex;align-items:center;gap:8px;margin:0 0 16px;color:var(--text2);font-size:.86rem}" +
        ".sp-connector-status::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--text3);flex:0 0 auto}" +
        ".sp-connector-status-connected{color:var(--success)}" +
        ".sp-connector-status-connected::before{background:var(--success);box-shadow:0 0 0 3px rgba(48,164,108,.16)}" +
        ".sp-connector-info{margin:0 0 18px;padding:14px 16px;background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);font-size:.86rem;line-height:1.5}" +
        ".sp-ha-connector{max-width:64ch;font-size:var(--text-lg);line-height:1.6;overflow-wrap:anywhere}" +
        ".sp-ha-connector .sp-connector-status{font-size:var(--text-md);font-weight:600;line-height:1.5;color:var(--text);margin-bottom:4px}" +
        ".sp-ha-connector .sp-connector-status-connected{color:var(--success)}" +
        ".sp-ha-connector h4{font-size:var(--text-lg);font-weight:600;line-height:1.4;margin:0 0 10px}" +
        ".sp-ha-connector p{margin:0 0 12px}.sp-ha-connector p:last-child{margin-bottom:0}" +
        ".sp-ha-setup-steps{padding-inline-start:24px;margin:0 0 20px}.sp-ha-setup-steps li{padding-inline-start:6px}.sp-ha-setup-steps li+li{margin-top:16px}" +
        ".sp-ha-setup-steps li::marker{color:var(--text2);font-weight:600}.sp-ha-setup-steps strong{font-weight:600}" +
        ".sp-ha-connector code{display:inline-block;padding:2px 8px;border-radius:6px;background:var(--surface2);font-size:.95em;user-select:text}" +
        ".sp-ha-connector .sp-connector-info:not(.sp-ha-offline-info){margin:0;padding:0;border:0;background:none;font-size:inherit;line-height:inherit}" +
        ".sp-ha-connector .sp-action-btn{min-height:44px;max-width:100%;white-space:normal;text-align:start;margin-top:4px}" +
        ".sp-ha-connector .sp-action-btn:disabled{opacity:.5;cursor:default}" +
        ".sp-ha-connector .sp-ha-offline-info{margin:0 0 18px;padding:0;border:0;background:none;border-radius:0}" +
        ".sp-ha-offline-info .sp-connector-status{margin-bottom:4px}.sp-ha-offline-info p{margin:0 0 8px}" +
        ".sp-hidden{display:none!important}" +
        ".sp-support-btn{position:fixed;right:28px;bottom:28px;z-index:150;display:inline-block;line-height:0}" +
        ".sp-support-link{display:block;width:214px;height:60px;border-radius:999px;overflow:hidden;text-indent:-9999px;white-space:nowrap}" +
        ".sp-support-btn.sp-support-hidden{display:none}" +
        ".fade-in{animation:fadeIn .3s ease}" +
        "@keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}" +
        ".sp-wrap{display:flex;justify-content:center;padding:16px var(--gap) 4px;user-select:none}" +
        ".sp-selection-box{position:fixed;box-sizing:border-box;z-index:10;pointer-events:none;" +
        "border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent)}" +
        ".sp-screen{" + previewThemeCss("Dark") + "}" +
        ".sp-screen.sp-theme-light{" + previewThemeCss("Light") + "}" +
        ".sp-screen{width:var(--screen-w);aspect-ratio:var(--screen-aspect);background:var(--preview-background);" +
        "border-radius:var(--radius);position:relative;overflow:hidden;" +
        "box-shadow:0 2px 20px rgba(0,0,0,.35);outline:2px solid var(--surface);" +
        "container-type:inline-size;font-family:Roboto,sans-serif;user-select:none}" +
        ".sp-config-busy .sp-screen{pointer-events:none}" +
        ".sp-config-locked .sp-screen{filter:grayscale(1) brightness(.58);opacity:.62;pointer-events:none}" +
        ".sp-config-locked .sp-screen::after{content:'';position:absolute;inset:0;background:rgba(80,80,84,.28);z-index:5}" +
        ".sp-topbar{position:absolute;top:0;left:0;right:0;height:var(--grid-top,var(--topbar-h));box-sizing:border-box;" +
        "display:flex;align-items:center;gap:.5cqw;padding:var(--topbar-pad);padding-block:0;z-index:1}" +
        ".sp-topbar.sp-hidden{display:none}" +
        ".sp-clockbar-section{height:100%;min-width:0;flex:1;display:flex;align-items:center;gap:.4cqw;position:relative}" +
        ".sp-clockbar-left{justify-content:flex-start}.sp-clockbar-middle{justify-content:center}.sp-clockbar-right{justify-content:flex-end}" +
        ".sp-clockbar-subpage-title,.sp-clockbar-subpage-label,.sp-temp,.sp-clock{font-size:var(--btn-label);line-height:1.2;color:var(--preview-clockbar-text);font-weight:var(--btn-label-weight,400)}" +
        ".sp-clockbar-subpage-title{display:flex;align-items:center;gap:.25rem;white-space:nowrap;overflow:hidden;min-width:0}" +
        ".sp-clockbar-subpage-icon{font-size:.92rem;width:1.8em;height:1.8em;flex:none;object-fit:contain;border-radius:22%;" +
        "margin-left:calc(var(--grid-left) - var(--topbar-pad-x))}" +
        ".sp-clockbar-subpage-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}" +
        ".sp-btn-label{font-size:var(--btn-label);line-height:1.2;color:var(--card-text-color,var(--preview-text-primary));font-weight:var(--btn-label-weight,400)}" +
        ".sp-clockbar-item{height:min(36px,calc(100% - .45cqw));min-height:0;min-width:28px;border:1px solid transparent;border-radius:calc(var(--topbar-fs)*.3);" +
        "background:transparent;color:var(--preview-clockbar-text);display:flex;align-items:center;justify-content:center;padding:0 calc(var(--topbar-fs)*.28);" +
        "box-sizing:border-box;cursor:pointer;font:inherit;line-height:1;pointer-events:auto;transition:background .2s,border-color .2s,opacity .2s}" +
        ".sp-clockbar-item:hover{background:color-mix(in srgb,var(--preview-clockbar-text) 10%,transparent);border-color:var(--preview-border)}" +
        ".sp-clockbar-item.sp-selected{border-color:var(--accent);background:var(--accent-soft)}" +
        ".sp-clockbar-item.sp-clockbar-hidden{opacity:.7;background:var(--preview-surface-secondary);border-color:var(--preview-border)}" +
        ".sp-clockbar-item.sp-clockbar-hidden.sp-selected{opacity:.65;border-color:var(--accent)}" +
        ".sp-clockbar-network{padding:0;width:calc(var(--btn-label)*1.5);min-width:calc(var(--btn-label)*1.5)}" +
        ".sp-temp{white-space:nowrap;opacity:0;transition:opacity .3s}" +
        ".sp-temp.sp-visible{opacity:1}" +
        ".sp-clock{white-space:nowrap;opacity:1;transition:opacity .3s}" +
        ".sp-topbar .sp-network-preview{color:var(--preview-clockbar-text);font-size:var(--btn-label);" +
        "line-height:1;width:calc(var(--topbar-fs)*1.05);height:1em;display:flex;align-items:center;" +
        "justify-content:center;opacity:0;transition:opacity .3s}" +
        ".sp-topbar .sp-network-preview::before{font-size:inherit;line-height:inherit}" +
        ".sp-network-preview.sp-visible{opacity:1}" +
        ".sp-main{position:absolute;top:var(--grid-top);left:var(--grid-left);right:var(--grid-right);bottom:var(--grid-bottom);" +
        "display:grid;grid-template-columns:var(--grid-cols);grid-template-rows:var(--grid-rows);gap:var(--grid-gap);overflow:hidden;transition:opacity .2s}" +
        ".sp-main.sp-grid-loading{visibility:hidden;opacity:0;pointer-events:none;transition:opacity .2s,visibility 0s}" +
        ".sp-btn{border-radius:var(--btn-r);padding:var(--btn-pad);" +
        "display:flex;flex-direction:column;justify-content:space-between;" +
        "cursor:pointer;transition:background-color .2s,box-shadow .2s,filter .2s,opacity .2s,transform .2s,color .2s;box-sizing:border-box;border:0;" +
        "position:relative;overflow:hidden;min-width:0;color:var(--card-text-color,var(--preview-text-primary))}" +
        ".sp-btn:hover{filter:brightness(1.15)}" +
        ".sp-resize-handle{position:absolute;right:var(--resize-handle-offset,2px);bottom:var(--resize-handle-offset,2px);width:32px;height:32px;padding:0;border:0;background:transparent;color:var(--card-text-color,#fff);cursor:nwse-resize;touch-action:none;opacity:0;z-index:5}" +
        ".sp-resize-handle svg{width:100%;height:100%;pointer-events:none;fill:none;stroke:currentColor;stroke-width:5;stroke-linecap:round}" +
        ".sp-btn:hover>.sp-resize-handle,.sp-resize-handle:focus-visible,.sp-btn.sp-resizing>.sp-resize-handle{opacity:1}" +
        ".sp-btn.sp-resizing>.sp-resize-handle{color:var(--accent)}" +
        ".sp-btn.sp-resizing{transition:none;z-index:6;filter:none}" +
        "@media(hover:none){.sp-resize-handle{opacity:1}}" +
        ".sp-btn.sp-selected:hover{filter:none}" +
        ".sp-drag-active .sp-btn:hover{filter:none}" +
        ".sp-card-outline{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;display:none;" +
        "fill:none;stroke:var(--card-outline-color,var(--accent));stroke-width:4}" +
        ".sp-btn.sp-selected>.sp-card-outline,.sp-empty-cell>.sp-card-outline{display:block}" +
        ".sp-empty-cell>.sp-card-outline{stroke-dasharray:8 6}" +
        ".sp-btn.sp-media-group-active:not(.sp-drop-placeholder)>.sp-card-outline{display:block;stroke-width:6}" +
        ".sp-btn.sp-selected:hover{filter:none}" +
        ".sp-btn-has-bg{background-repeat:no-repeat;opacity:1}" +
        ".sp-btn-has-bg .sp-btn-icon,.sp-btn-has-bg .sp-btn-label,.sp-btn-has-bg .sp-sensor-badge,.sp-btn-has-bg .sp-subpage-badge," +
        ".sp-btn-has-bg .sp-sensor-preview,.sp-btn-has-bg .sp-sensor-unit,.sp-btn-has-bg .sp-media-now-title,.sp-btn-has-bg .sp-media-now-artist," +
        ".sp-btn-has-bg .sp-weather-days,.sp-btn-has-bg .sp-weather-temperature-high,.sp-btn-has-bg .sp-weather-wind-speed,.sp-btn-has-bg .sp-rainfall-value{" +
        "color:#fff;opacity:1;text-shadow:1px 1px rgba(0,0,0,.8)}" +
        ".sp-btn-icon{position:absolute;left:var(--btn-pad);top:var(--btn-pad);" +
        "font-size:var(--btn-icon);line-height:1;color:var(--card-text-color,var(--preview-text-primary));z-index:1}" +
        ".sp-btn-icon.sp-companion-app-icon{width:var(--btn-icon);height:var(--btn-icon);object-fit:contain;border-radius:0;z-index:0;pointer-events:none}" +
        ".sp-btn.sp-companion-app-icon-fit-card:not(.sp-back-btn):active>.sp-card-outline{" +
        "display:block;stroke:var(--card-active-color);stroke-width:6}" +
        ".sp-btn.sp-companion-app-icon-card:active{background-color:var(--sp-companion-app-icon-active)!important;--card-text-color:var(--sp-companion-app-icon-active-text)!important;filter:none}" +
        ".sp-btn>.sp-btn-label,.sp-btn>.sp-btn-label-row{margin-top:auto}" +
        ".sp-obs-label.sp-btn-label-row,.sp-btn-label-stacked.sp-btn-label-row{display:block}.sp-obs-detail,.sp-btn-sublabel{display:block;margin-top:.1em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--btn-sublabel,calc(var(--btn-label)*.82));opacity:.8}.sp-obs-detail:empty{display:none}.sp-obs-unavailable .sp-btn-label,.sp-obs-unavailable .sp-obs-detail,.sp-obs-unavailable .sp-btn-icon{opacity:.6}" +
        ".sp-btn-label{display:block;max-height:var(--btn-label-max-height);overflow:hidden;word-break:break-word;min-height:0}" +
        ".sp-btn.sp-weather-wind-card>.sp-btn-label{max-height:none}" +
        ".sp-weather-wind-speed{display:block;margin-top:.2em}" +
        ".sp-editable-title{cursor:text;pointer-events:auto}.sp-editable-title:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
        ".sp-card-name-input{display:block;box-sizing:border-box;width:100%;min-width:0;margin:0;padding:0;border:0;border-bottom:1px solid currentColor;border-radius:0;outline:none;background:transparent;color:inherit;font:inherit;line-height:inherit;user-select:text}" +
        ".sp-image-label-stack:has(.sp-card-name-input){min-width:5em;max-width:100%;font-size:var(--btn-label);line-height:1.2;color:#fff}" +
        ".sp-sensor-badge{position:absolute;top:var(--sensor-top);right:var(--sensor-right);font-size:var(--sensor-fs);opacity:.5}" +
        ".sp-sensor-preview{display:flex;align-items:baseline;gap:.18em;color:var(--card-text-color,var(--preview-text-primary))}" +
        ".sp-climate-temp-card .sp-sensor-preview{position:absolute;left:var(--btn-pad);top:var(--btn-pad)}" +
        ".sp-climate-temp-card .sp-btn-label-row{margin-top:auto}" +
        ".sp-btn-big .sp-sensor-preview-large .sp-sensor-value,.sp-btn-wide .sp-sensor-preview-large .sp-sensor-value{font-size:calc(var(--btn-icon)*2.5);font-weight:300}" +
        ".sp-btn-big .sp-sensor-preview-large .sp-sensor-unit,.sp-btn-wide .sp-sensor-preview-large .sp-sensor-unit{transform:translateY(var(--large-sensor-unit-offset-y,-20px))}" +
        ".sp-forecast-preview{white-space:nowrap;gap:0}" +
        ".sp-btn.sp-rainfall-card>.sp-btn-label{max-height:none}.sp-rainfall-value{display:block;margin-top:.2em}" +
        ".sp-weather-daily-card{font-size:var(--btn-label)}" +
        ".sp-weather-days{display:grid;width:100%;height:100%;min-height:0;align-items:stretch;overflow:hidden;gap:1.25em}" +
        ".sp-weather-day{min-width:0;min-height:0;display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:.2em;font-size:var(--btn-label);white-space:nowrap}" +
        ".sp-weather-day[hidden]{display:none}.sp-weather-day .mdi{font-size:var(--btn-icon);line-height:1;margin-bottom:auto}" +
        ".sp-weather-grid .sp-weather-day{justify-content:center}.sp-weather-grid .sp-weather-day .mdi{margin-bottom:var(--weather-icon-gap)}" +
        ".sp-weather-wind-speed,.sp-rainfall-value,.sp-weather-temperature-high{white-space:nowrap;font-size:var(--btn-small-text);color:var(--card-text-color,var(--preview-text-primary));opacity:.7}" +
        ".sp-sensor-value{font-size:var(--btn-icon);line-height:1;font-weight:300}" +
        ".sp-sensor-unit{font-size:var(--btn-label);line-height:1;color:var(--card-text-color,var(--preview-text-primary))}" +
        ".sp-slider-preview{position:absolute;inset:0;border-radius:var(--r);overflow:hidden;pointer-events:none}" +
        ".sp-slider-track{display:block;width:100%;height:100%;position:relative}" +
        ".sp-slider-fill{position:absolute;left:0;bottom:0;width:100%;height:80%;background:var(--card-slider-fill-color,var(--card-active-color,var(--screen-primary)));" +
        "border-radius:var(--r)}" +
        ".sp-cover-preview .sp-slider-fill{top:0;bottom:auto}" +
        ".sp-image-card{padding:0}" +
        ".sp-image-preview{position:absolute;inset:0;display:block;overflow:hidden;border-radius:var(--btn-r);" +
        "background:var(--screen-tertiary)}" +
        ".sp-image-preview-icon{position:absolute;left:var(--btn-pad);top:var(--btn-pad);" +
        "font-size:var(--btn-icon);line-height:1;color:#fff}" +
        ".sp-image-label{position:absolute;left:0;right:0;bottom:0;box-sizing:border-box;" +
        "padding:var(--btn-pad);z-index:1;pointer-events:none}" +
        ".sp-image-label-stack{position:relative;display:block}" +
        ".sp-image-label-text{font-size:var(--btn-label);line-height:1.2;font-weight:var(--btn-label-weight,400);" +
        "display:block;max-height:var(--btn-label-max-height);overflow:hidden;word-break:break-word;min-height:0}" +
        ".sp-image-label-shadow{position:absolute;inset:1px -1px -1px 1px;color:rgba(0,0,0,.5)}" +
        ".sp-image-label-main{position:relative;color:#fff}" +
        ".sp-media-cover-placeholder .sp-image-label-main{color:var(--card-text-color,var(--preview-text-primary))}" +
        ".sp-media-cover-placeholder .sp-image-label-shadow{display:none}" +
        ".sp-btn-double .sp-image-label-text,.sp-btn-wide .sp-image-label-text,.sp-btn-extra-tall .sp-image-label-text,.sp-btn-extra-wide .sp-image-label-text,.sp-btn-big .sp-image-label-text,.sp-btn-extra-large .sp-image-label-text,.sp-btn-max-wide .sp-image-label-text,.sp-btn-max-tall .sp-image-label-text,.sp-btn-portrait-large .sp-image-label-text,.sp-btn-landscape-large .sp-image-label-text,.sp-btn-ultra-wide .sp-image-label-text{max-height:var(--btn-label-max-height-dbl)}" +
        ".sp-media-h-slider{position:absolute;left:8%;right:8%;bottom:10%;height:7.5%;border-radius:999px;" +
        "background:var(--preview-track-background);overflow:hidden;pointer-events:none}" +
        ".sp-media-h-slider span{display:block;width:62%;height:100%;background:var(--card-text-color,var(--preview-text-primary));border-radius:999px}" +
        ".sp-media-position-time{z-index:1}" +
        ".sp-media-now-title{font-size:var(--media-title);line-height:1.08;color:var(--card-text-color,var(--preview-text-primary));font-weight:300;z-index:1;" +
        "display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;word-break:break-word}" +
        ".sp-media-now-artist{font-size:var(--btn-label);line-height:1.2;color:var(--card-text-color,var(--preview-text-primary));font-weight:var(--btn-label-weight,400)}" +
        ".sp-media-cover-details-card .sp-media-now-title,.sp-media-cover-details-card .sp-media-now-artist,.sp-media-cover-details-card .sp-btn-label{color:#fff}" +
        ".sp-media-cover-details-single .sp-media-now-artist{white-space:nowrap;text-overflow:ellipsis;word-break:normal;max-height:none}" +
        ".sp-btn-big .sp-media-cover-details-title{font-size:var(--media-cover-artist)}" +
        ".sp-btn-big.sp-media-cover-control-fonts .sp-media-cover-details-title{font-size:calc(var(--btn-label)*1.75)}" +
        ".sp-btn-extra-large .sp-media-cover-details-title,.sp-btn-portrait-large .sp-media-cover-details-title{font-size:var(--media-cover-title)}" +
        ".sp-btn-extra-large .sp-media-cover-details-row .sp-media-now-artist,.sp-btn-portrait-large .sp-media-cover-details-row .sp-media-now-artist{font-size:var(--media-cover-artist)}" +
        ".sp-btn-extra-large .sp-media-cover-details-row .sp-media-now-artist{font-weight:300}" +
        ".sp-btn-big.sp-media-cover-details-card,.sp-btn-extra-large.sp-media-cover-details-card,.sp-btn-portrait-large.sp-media-cover-details-card{justify-content:flex-start}" +
        ".sp-media-cover-artwork{background-image:radial-gradient(circle at 68% 28%,#ea80fc 0 13%,transparent 34%),linear-gradient(135deg,#3949ab 0%,#00897b 48%,#ff7043 100%)}" +
        ".sp-media-cover-tint{position:absolute;inset:-2px;background:rgba(49,49,49,.6);z-index:0}" +
        ".sp-media-cover-details-title{margin:var(--btn-pad) var(--btn-pad) 0}" +
        ".sp-btn-label-row.sp-media-cover-details-row{width:auto;margin:0 var(--btn-pad) var(--btn-pad)}" +
        ".sp-btn-big .sp-media-cover-details-row{margin-top:calc(var(--btn-pad)*.5)}" +
        ".sp-btn-double{grid-row:span 2}" +
        ".sp-btn-double .sp-btn-label,.sp-btn-double .sp-btn-label-row .sp-btn-label{max-height:var(--btn-label-max-height-dbl)}" +
        ".sp-btn-double .sp-media-now-title{-webkit-line-clamp:2}" +
        ".sp-btn-wide{grid-column:span 2}" +
        ".sp-btn-wide .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-btn-extra-tall{grid-row:span 3}" +
        ".sp-btn-extra-tall .sp-btn-label,.sp-btn-extra-tall .sp-btn-label-row .sp-btn-label{max-height:var(--btn-label-max-height-dbl)}" +
        ".sp-btn-extra-tall .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-btn-extra-wide{grid-column:span 3}" +
        ".sp-btn-extra-wide .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-btn-big{grid-row:span 2;grid-column:span 2}" +
        ".sp-btn-big .sp-btn-label,.sp-btn-big .sp-btn-label-row .sp-btn-label{max-height:var(--btn-label-max-height-dbl)}" +
        ".sp-btn-big .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-btn-extra-large{grid-row:span 3;grid-column:span 3}" +
        ".sp-btn-extra-large .sp-btn-label,.sp-btn-extra-large .sp-btn-label-row .sp-btn-label{max-height:var(--btn-label-max-height-dbl)}" +
        ".sp-btn-extra-large .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-btn-big .sp-media-cover-details-title{-webkit-line-clamp:2}" +
        ".sp-btn-wide .sp-media-cover-details-title,.sp-btn-extra-wide .sp-media-cover-details-title{-webkit-line-clamp:2}" +
        ".sp-btn-extra-large .sp-media-cover-details-title{-webkit-line-clamp:5}" +
        ".sp-btn-max-wide{grid-row:span 2;grid-column:span 3}" +
        ".sp-btn-max-tall{grid-row:span 3;grid-column:span 2}" +
        ".sp-btn-portrait-large{grid-row:span 4;grid-column:span 3}" +
        ".sp-btn-landscape-large{grid-row:span 3;grid-column:span 4}" +
        ".sp-btn-ultra-wide{grid-column:span 5}" +
        ".sp-btn-ultra-wide .sp-media-now-title{-webkit-line-clamp:var(--btn-lines-dbl)}" +
        ".sp-empty-cell{--card-outline-color:color-mix(in srgb,var(--preview-text-muted) 70%,var(--preview-background));border:0;background:transparent;" +
        "border-radius:var(--empty-r);position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;" +
        "cursor:pointer;transition:background-color .2s}" +
        ".sp-empty-cell>.sp-add-pill{z-index:2}" +
        ".sp-info-only-hidden{cursor:default;pointer-events:none}.sp-empty-cell.sp-info-only-hidden>.sp-card-outline{display:none}" +
        ".sp-empty-cell:hover{--card-outline-color:var(--accent)}" +
        ".sp-drag-active .sp-empty-cell:hover{--card-outline-color:color-mix(in srgb,var(--preview-text-muted) 70%,var(--preview-background))}" +
        ".sp-add-pill{display:inline-flex;align-items:center;justify-content:center;min-width:8cqw;" +
        "height:4.6cqw;padding:0 1.8cqw;border-radius:9999px;border:1px solid var(--preview-border);" +
        "background:var(--preview-surface-primary);opacity:0;pointer-events:none;" +
        "transform:scale(.92);transition:opacity .16s,transform .16s,border-color .2s,background-color .2s}" +
        ".sp-empty-cell:hover .sp-add-pill{border-color:var(--accent-hover);background:var(--accent-soft);opacity:1;transform:scale(1)}" +
        ".sp-drag-active .sp-empty-cell:hover .sp-add-pill{opacity:0;transform:scale(.92)}" +
        ".sp-empty-cell .sp-add-icon{font-size:2.8cqw;color:var(--card-text-color,var(--preview-text-primary))}" +
        ".sp-empty-cell.sp-drop-placeholder{--card-outline-color:rgba(92,156,245,.5)!important;" +
        "background:rgba(92,156,245,.08) !important;cursor:default;pointer-events:none}" +
        ".sp-btn.sp-drop-placeholder{box-shadow:0 0 0 2px rgba(92,156,245,.6),0 0 12px rgba(92,156,245,.25) !important;" +
        "background:rgba(92,156,245,.08) !important}" +
        (dragAnimation ? ".sp-btn.sp-dragging{opacity:.4;transform:scale(.95)}" +
            ".sp-empty-cell.sp-drop-placeholder{--card-outline-color:rgba(92,156,245,.5)}" : "") +
        ".sp-hint{text-align:center;font-size:.7rem;color:var(--text3);padding:8px 0 12px;user-select:none}" +
        ".sp-storage-hint{text-align:left}" +
        ".sp-selection-bar{display:none;align-items:center;justify-content:space-between;gap:12px;" +
        "width:100%;max-width:1080px;margin:0 auto;box-sizing:border-box;overflow:hidden;" +
        "padding:14px var(--gap);background:var(--surface);" +
        "color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;user-select:none}" +
        ".sp-selection-bar.sp-visible{display:flex}" +
        ".sp-selection-label{font-size:.85rem;color:var(--text2);margin-right:auto;min-width:0;" +
        "overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
        ".sp-selection-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}" +
        ".sp-selection-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;" +
        "border:1px solid var(--border);border-radius:var(--action-r);background:var(--surface2);" +
        "color:var(--text);padding:8px 12px;font-size:var(--text-sm);font-weight:500;cursor:pointer;" +
        "font-family:inherit;transition:all .2s;min-height:34px}" +
        ".sp-selection-btn:hover{background:var(--border);border-color:var(--text3)}" +
        ".sp-selection-btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}" +
        ".sp-selection-btn-primary:hover{background:var(--accent-hover);border-color:var(--accent-hover)}" +
        ".sp-selection-btn:focus-visible{outline:none;box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-selection-btn:disabled,.sp-selection-btn:disabled:hover{opacity:.45;cursor:not-allowed;background:var(--surface2);border-color:var(--border);color:var(--text2)}" +
        ".sp-selection-btn .mdi{font-size:16px;line-height:1}" +
        "@media(max-width:600px){.sp-selection-bar{margin-left:0;margin-right:0;padding:12px var(--gap);gap:8px}" +
        ".sp-selection-actions{gap:6px}.sp-selection-btn{padding:8px 10px}" +
        ".sp-selection-btn[aria-label='Card actions']{width:36px;padding:0}.sp-selection-btn .mdi{flex-shrink:0}}" +
        ".sp-config{padding:var(--gap) var(--gap) var(--gap)}" +
        ".sp-settings-status-header{display:flex;align-items:baseline;justify-content:space-between;" +
        "gap:12px;margin:48px 2px 14px;color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
        ".sp-config>.sp-settings-status-header:first-child,.sp-config>.sp-connectors-section:first-child{margin-top:10px}" +
        ".sp-connectors-heading.sp-settings-status-header{margin-top:0}" +
        ".sp-settings-status-title{font-size:var(--text-xs);font-weight:700;text-transform:uppercase;letter-spacing:.06em}" +
        ".sp-settings-overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.6);" +
        "z-index:180;align-items:center;justify-content:center;" +
        "backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}" +
        ".sp-settings-overlay.sp-visible{display:flex}" +
        ".sp-settings-modal{position:relative;background:var(--bg);border:1px solid var(--border);" +
        "border-radius:var(--radius);width:90%;max-width:420px;max-height:80dvh;" +
        "overflow:hidden;box-shadow:var(--shadow-3);margin:40px}" +
        ".sp-settings-modal.sp-card-type-picker-open{max-width:720px}" +
        ".sp-settings-overlay>.sp-settings-modal{display:flex}" +
        ".sp-settings-modal>.sp-config{display:flex;flex-direction:column;flex:1;min-width:0;padding-inline:0}" +
        ".sp-settings-modal>.sp-config>.sp-panel{flex:1 1 auto;overflow:auto;border-radius:0;padding-inline:var(--gap);padding-bottom:12px}" +
        ".sp-settings-modal .sp-btn-row--save{flex:none}" +
        "@media(max-width:600px){.sp-settings-modal{width:100%;max-width:none;max-height:none;" +
        "height:100dvh;margin:0;border-radius:0;border:none}}" +
        ".sp-settings-close{position:absolute;top:10px;right:12px;width:36px;height:36px;" +
        "border-radius:999px;border:1px solid var(--border);background:var(--surface2);" +
        "color:var(--text2);display:flex;align-items:center;justify-content:center;" +
        "font-size:20px;cursor:pointer;z-index:1;line-height:1;padding:0;" +
        "transition:background .2s,border-color .2s,color .2s}" +
        ".sp-transfer-overlay{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:260;" +
        "display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}" +
        ".sp-transfer-dialog,.sp-reset-dialog,.sp-dialog{position:relative;width:min(620px,100%);max-height:90vh;overflow:auto;" +
        "box-sizing:border-box;padding:24px;background:var(--bg);border:1px solid var(--border);" +
        "border-radius:var(--radius);box-shadow:var(--shadow-3);color:var(--text);" +
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
        ".sp-transfer-dialog h2,.sp-reset-dialog h2,.sp-dialog h2{margin:0 44px 12px 0;font-size:var(--text-xl);font-weight:600}" +
        ".sp-transfer-dialog p,.sp-reset-dialog p,.sp-dialog p{margin:0 0 14px;color:var(--text2);line-height:1.45}" +
        ".sp-reset-dialog,.sp-dialog{position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 32px));" +
        "max-height:calc(100dvh - 32px);font-size:.875rem;font-weight:400;outline:none}" +
        ".sp-reset-dialog h2,.sp-dialog h2{margin-right:0}.sp-reset-dialog p{margin-bottom:0}" +
        ".sp-reset-dialog::backdrop,.sp-dialog::backdrop{background:rgba(0,0,0,.65);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}" +
        ".sp-reset-confirm{width:min(580px,calc(100% - 32px));padding:28px;background:var(--surface);border-radius:18px}" +
        ".sp-reset-confirm h2{margin-bottom:16px}.sp-reset-confirm>p{margin-bottom:22px;line-height:1.6}" +
        ".sp-reset-warning{display:flex;align-items:flex-start;gap:14px;padding:16px;margin:0 0 20px;" +
        "border:1px solid rgba(241,65,88,.4);border-radius:14px;background:rgba(241,65,88,.1)}" +
        ".sp-reset-warning svg{width:24px;height:24px;flex:none;fill:none;stroke:var(--danger);stroke-width:2;stroke-linecap:round}" +
        ".sp-reset-warning p{line-height:1.6}.sp-reset-confirm .sp-field{margin-bottom:24px}" +
        ".sp-reset-confirm .sp-field-label{color:var(--text);font-weight:600;font-size:.875rem}" +
        ".sp-reset-confirm .sp-input{min-height:44px}.sp-reset-confirm-actions,.sp-dialog-actions{justify-content:flex-end;gap:12px}" +
        ".sp-action-btn.sp-reset-danger{background:var(--danger);color:#fff}" +
        ".sp-action-btn.sp-reset-danger:hover:enabled{filter:brightness(.9)}" +
        ".sp-reset-confirm .sp-action-btn:disabled,.sp-dialog .sp-action-btn:disabled{opacity:.4;cursor:not-allowed}" +
        "@media(max-width:480px){.sp-reset-confirm{padding:20px}.sp-reset-confirm-actions{flex-wrap:wrap}}" +
        ".sp-backup-btn.sp-reset-danger{background:var(--danger);border-color:var(--danger);color:#fff}" +
        ".sp-backup-btn.sp-reset-danger:hover{filter:brightness(.9)}" +
        ".sp-transfer-close{position:absolute;top:14px;right:14px;width:36px;height:36px;border-radius:999px;" +
        "border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer;" +
        "display:flex;align-items:center;justify-content:center;padding:0;z-index:1;line-height:1;" +
        "touch-action:manipulation;" +
        "transition:background .2s,border-color .2s,color .2s}" +
        ".sp-transfer-close:hover{background:var(--border);border-color:var(--text3);color:var(--text)}" +
        ".sp-transfer-close:focus-visible{outline:none;border-color:var(--accent);" +
        "box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-transfer-close-icon{width:20px;height:20px;display:block;fill:currentColor;pointer-events:none}" +
        ".sp-transfer-dialog .sp-transfer-code{width:100%;min-height:170px;box-sizing:border-box;" +
        "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:400;" +
        "font-size:.78rem;word-break:break-all}" +
        ".sp-transfer-note{margin-top:10px!important;font-size:.82rem}" +
        ".sp-transfer-error{min-height:20px;margin-top:8px;font-size:.86rem;color:var(--danger)}" +
        ".sp-transfer-actions{justify-content:flex-end}" +
        "@media(max-width:600px){.sp-transfer-overlay{padding:0}.sp-transfer-dialog{width:100%;height:100%;" +
        "max-height:none;border:0;border-radius:0;padding:20px}.sp-transfer-code{min-height:45vh}" +
        ".sp-transfer-actions{position:sticky;bottom:0;background:var(--bg);padding-top:12px}}" +
        ".sp-settings-close:hover{background:var(--border);border-color:var(--text3);color:var(--text)}" +
        ".sp-settings-close:focus-visible{outline:none;border-color:var(--accent);" +
        "box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-settings-close-icon{width:20px;height:20px;display:block;fill:currentColor;pointer-events:none}" +
        ".sp-section-title{font-size:var(--text-sm);font-weight:600;color:var(--text2);" +
        "margin:var(--gap) 0 8px;letter-spacing:-.01em}" +
        ".sp-settings-modal .sp-section-title{font-size:1.05rem;color:var(--text);" +
        "margin:0 0 20px;letter-spacing:-.01em}" +
        ".sp-settings-modal .sp-panel{background:none;border:none;padding:0;margin:0}" +
        ".sp-settings-modal>.sp-config>:is(.sp-section-title,.sp-btn-row--save){margin-inline:var(--gap)}" +
        ".sp-card-type-picker-field{margin-bottom:0}" +
        ".sp-card-type-tabs{display:flex;gap:6px;margin:0 0 14px;padding-bottom:2px;border-bottom:1px solid var(--border)}" +
        ".sp-card-type-tab{border:0;border-bottom:2px solid transparent;background:none;color:var(--text2);padding:8px 10px;font:inherit;font-size:.84rem;cursor:pointer}" +
        ".sp-card-type-tab[aria-selected='true']{color:var(--text);border-bottom-color:var(--accent);font-weight:600}" +
        ".sp-card-type-tab:focus-visible{outline:none;box-shadow:0 0 0 3px var(--accent-soft);border-radius:4px}" +
        ".sp-card-type-readonly .sp-readonly-value{padding:10px 12px;border:1px solid var(--border);border-radius:6px;background:var(--surface2);color:var(--text);font-size:.9rem}" +
        ".sp-card-type-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}" +
        ".sp-card-type-back{margin-bottom:12px}" +
        ".sp-card-type-heading{margin:0 0 10px;font-size:.9rem;font-weight:600;color:var(--text2)}" +
        "#sp-card-type-picker>section+section{margin-top:20px}" +
        ".sp-card-type-option{min-width:0;min-height:112px;display:flex;align-items:flex-start;gap:13px;" +
        "padding:16px;border:1px solid var(--border);border-radius:8px;background:var(--surface);" +
        "color:var(--text);font-family:inherit;text-align:left;cursor:pointer;transition:background .2s,border-color .2s,box-shadow .2s}" +
        ".sp-card-type-option:hover{background:var(--surface2);border-color:var(--text3)}" +
        ".sp-card-type-option:focus-visible{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-card-type-option:disabled{opacity:.48;cursor:not-allowed}" +
        ".sp-card-type-icon{width:34px;height:34px;border-radius:8px;background:var(--accent-soft);" +
        "color:var(--accent-hover);position:relative;font-size:22px;line-height:1;flex:0 0 auto}" +
        ".sp-card-type-app-icon{object-fit:contain;background:none}" +
        ".sp-card-type-icon::before{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);line-height:1}" +
        ".sp-card-type-copy{display:grid;gap:6px;min-width:0}" +
        ".sp-card-type-title{font-size:.93rem;font-weight:600;line-height:1.25;color:var(--text);overflow-wrap:anywhere}" +
        ".sp-card-type-description{font-size:var(--text-xs);line-height:1.35;color:var(--text2);overflow-wrap:anywhere}" +
        "@media(max-width:600px){.sp-card-type-grid{gap:10px}.sp-card-type-option{min-height:0;" +
        "padding:12px 14px;gap:12px;align-items:center}.sp-card-type-icon{width:30px;height:30px;" +
        "border-radius:7px;font-size:20px}.sp-card-type-copy{gap:3px}.sp-card-type-title{font-size:.88rem}" +
        ".sp-card-type-description{font-size:.75rem;line-height:1.3}}" +
        ".card{background:var(--surface);border:1px solid var(--border);" +
        "border-radius:var(--radius);padding:24px;margin-bottom:var(--gap);transition:border-color .2s}" +
        ".card:hover{border-color:var(--text3)}" +
        ".card h3{font-size:var(--text-md);font-weight:600;margin-bottom:14px;color:var(--text);" +
        "letter-spacing:-.01em}" +
        ".card-header{display:flex;justify-content:space-between;align-items:center;" +
        "cursor:pointer;user-select:none;" +
        "margin:-24px -24px 0 -24px;padding:24px 24px 0 24px}" +
        ".card-header h3{margin:0}" +
        ".card-body{padding-top:20px}" +
        ".sp-diagnostics-hint{display:flex;align-items:flex-start;gap:8px;margin:0 0 12px;padding:10px 12px;" +
        "background:var(--accent-soft);color:var(--accent-hover);border:1px solid var(--accent);" +
        "border-radius:8px;font-size:var(--text-sm);line-height:1.5}" +
        ".sp-diagnostics-hint .mdi{flex:none;font-size:1rem;line-height:1.2}" +
        ".sp-diagnostics-actions{display:flex;flex-wrap:wrap;gap:8px}" +
        ".sp-diagnostics-actions a{text-decoration:none}" +
        ".sp-diagnostics-note,.sp-diagnostics-status{color:var(--text2);font-size:var(--text-sm);margin:0 0 12px}" +
        ".sp-diagnostics-status:not(:empty){margin:12px 0 0;overflow-wrap:anywhere}" +
        ".sp-diagnostics-status:empty{margin:0}.sp-diagnostics-status[data-error]{color:var(--danger)}" +
        ".sp-diagnostics-preview{container-type:inline-size;display:grid;justify-items:center;width:min(100%,480px);margin:18px auto 0}" +
        ".sp-diagnostics-preview img{display:block;max-width:100%;height:auto;border-radius:var(--radius)}" +
        ".sp-diagnostics-dimensions{margin:8px 0 0}" +
        "@container(min-width:480px){.sp-diagnostics-preview img{image-rendering:pixelated}}" +
        ".card-chevron{display:inline-flex;align-items:center;justify-content:center;" +
        "width:24px;height:24px;color:var(--text3);transition:transform .25s ease;flex-shrink:0}" +
        ".card-chevron svg{width:100%;height:100%}" +
        ".card.collapsed .card-chevron{transform:rotate(-90deg)}" +
        ".card.collapsed .card-body{display:none}" +
        ".card-header-right{display:flex;align-items:center;gap:12px}" +
        ".card.collapsed .sp-card-header-action{display:none}" +
        ".sp-card-badge{display:inline-flex;align-items:center;gap:7px;min-height:24px;" +
        "padding:0 12px 0 10px;border-radius:999px;background:rgba(48,164,108,.16);" +
        "color:#30a46c;font-size:.68rem;font-weight:400;text-transform:uppercase;letter-spacing:.04em;line-height:1}" +
        ".sp-card-badge-dot{width:7px;height:7px;border-radius:999px;background:#30a46c;flex-shrink:0}" +
        ".card:not(.collapsed) .sp-card-badge{display:none}" +
        ".sp-card-badge.sp-hidden{display:none}" +
        ".sp-panel{background:var(--surface);border-radius:var(--radius);padding:24px;" +
        "margin-bottom:var(--gap);border:1px solid var(--border)}" +
        ".sp-camera-settings{display:flex;flex-direction:column;gap:24px;margin-bottom:0}" +
        ".sp-camera-settings>.sp-field,.sp-camera-settings>.sp-toggle-row{margin-bottom:0}" +
        ".sp-field{margin-bottom:24px}.sp-field.sp-hidden{display:none}.sp-field:last-child{margin-bottom:0}" +
        ".sp-metric-capacity-field{margin-bottom:8px}" +
        ".sp-field.sp-icon-on-field:last-child{margin-bottom:44px}" +
        ".sp-state-translation-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px 14px;margin-bottom:28px}" +
        ".sp-state-translation-grid .sp-field{margin-bottom:0}" +
        ".sp-field-stack{display:grid;gap:10px}" +
        ".sp-field-stack.sp-hidden{display:none}" +
        ".sp-field-label{display:block;font-size:var(--text-sm);font-weight:500;color:var(--text2);margin-bottom:8px}" +
        ".sp-field-info-button{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:-4px 0 -4px 2px;padding:0;border:0;background:none;color:inherit;cursor:help;font-size:.9rem;vertical-align:middle}" +
        ".sp-field-info-button:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}" +
        ".sp-field-info-text{display:none;font-size:.75rem;color:var(--text2);line-height:1.35;margin:6px 0 8px}" +
        ".sp-field-info-text.sp-visible{display:block}" +
        ".sp-shortcut-modifiers{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}" +
        ".sp-shortcut-modifier{min-height:36px;padding:7px 10px;border:1px solid var(--border);border-radius:9px;" +
        "background:var(--surface2);color:var(--text2);font:inherit;font-size:.8rem;cursor:pointer}" +
        ".sp-shortcut-modifier:hover{color:var(--text);border-color:var(--text3)}" +
        ".sp-shortcut-modifier.active{background:var(--accent-soft);border-color:var(--accent);color:var(--text)}" +
        ".sp-shortcut-modifier:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
        ".sp-setting-note{margin:8px 0 14px;color:var(--text2);font-size:var(--text-sm);line-height:1.4;overflow-wrap:anywhere}" +
        ".sp-input,.sp-select{width:100%;padding:10px 12px;background:var(--surface2);" +
        "border:1px solid var(--border);border-radius:10px;color:var(--text);font-size:var(--text-md);" +
        "font-family:inherit;box-sizing:border-box;outline:none;" +
        "transition:border-color .25s,box-shadow .25s}" +
        ".sp-textarea{min-height:84px;resize:vertical;line-height:1.35}" +
        ".sp-input[type=number]{color-scheme:dark}" +
        ".sp-input--no-stepper{-moz-appearance:textfield}" +
        ".sp-input--no-stepper::-webkit-outer-spin-button,.sp-input--no-stepper::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}" +
        ".sp-input:focus,.sp-select:focus{border-color:var(--accent);" +
        "box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-input.sp-input-error,.sp-select.sp-input-error{border-color:var(--danger);" +
        "box-shadow:0 0 0 3px rgba(241,65,88,.16)}" +
        ".sp-input--narrow{width:80px}" +
        ".sp-repeat-list{display:grid;gap:12px;margin-bottom:18px}" +
        ".sp-repeat-row{display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:8px;align-items:end}" +
        ".sp-repeat-field{margin-bottom:0}" +
        ".sp-icon-button{width:40px;height:40px;border:1px solid var(--border);border-radius:8px;" +
        "background:var(--surface2);color:var(--text2);display:inline-flex;align-items:center;justify-content:center;" +
        "font-size:18px;cursor:pointer;font-family:inherit;transition:background .25s,color .25s,border-color .25s}" +
        ".sp-icon-button:hover{background:var(--border);color:var(--text)}" +
        ".sp-icon-button.sp-card-header-action{width:24px;height:24px;margin-right:12px;border:0;" +
        "background:transparent;border-radius:0;color:var(--text3);font-size:20px;box-shadow:none}" +
        ".sp-icon-button.sp-card-header-action:hover,.sp-icon-button.sp-card-header-action:focus{" +
        "background:transparent;color:var(--text);box-shadow:none}" +
        ".sp-secondary-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;" +
        "border:1px solid var(--border);border-radius:var(--action-r);background:var(--surface2);" +
        "color:var(--text);padding:10px 14px;font-size:.875rem;font-weight:500;cursor:pointer;" +
        "font-family:inherit;transition:background .25s,border-color .25s}" +
        ".sp-secondary-btn:hover{background:var(--border);border-color:var(--text3)}" +
        ".sp-secondary-btn:disabled{opacity:.45;cursor:not-allowed}" +
        ".sp-select{appearance:none;-webkit-appearance:none;" +
        "background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2398989f' d='M6 8L1 3h10z'/%3E%3C/svg%3E\");" +
        "background-repeat:no-repeat;background-position:right 12px center;padding-right:32px}" +
        "select option{background:var(--surface);color:var(--text)}" +
        ".sp-entity-input-wrap{position:relative}" +
        ".sp-entity-dropdown{display:none;position:absolute;left:0;right:0;top:100%;margin-top:6px;" +
        "background:var(--surface2);border:1px solid var(--border);border-radius:8px;max-height:220px;" +
        "overflow-y:auto;z-index:60;box-shadow:var(--shadow-3);padding:0}" +
        ".sp-entity-dropdown.sp-open{display:block}" +
        ".sp-entity-option{display:block;width:100%;padding:10px 12px;background:transparent;border:0;" +
        "color:var(--text);font-size:.875rem;line-height:1.4;font-family:inherit;text-align:left;" +
        "cursor:pointer;box-sizing:border-box}" +
        ".sp-entity-option:hover,.sp-entity-option:focus{background:var(--accent-soft);outline:none}" +
        ".sp-field-error{font-size:.75rem;color:#f66f81;margin-top:6px;line-height:1.35}" +
        ".sp-card-bg-field{display:grid;gap:10px}" +
        ".sp-card-bg-preview{width:min(220px,100%);aspect-ratio:1/1;border:1px solid var(--border);border-radius:8px;" +
        "background:#111 center/cover no-repeat;box-sizing:border-box;position:relative;overflow:hidden;" +
        "display:flex;flex-direction:column;justify-content:space-between;padding:14px}" +
        ".sp-card-bg-preview-empty{background:linear-gradient(135deg,var(--surface2),var(--surface))}" +
        ".sp-card-bg-preview-icon,.sp-card-bg-preview-title{position:relative;z-index:1;color:#fff;" +
        "filter:drop-shadow(0 2px 3px rgba(0,0,0,.72)) drop-shadow(0 0 8px rgba(0,0,0,.35))}" +
        ".sp-card-bg-preview-icon{font-size:34px;line-height:1}" +
        ".sp-card-bg-preview-title{font-size:1rem;line-height:1.2;font-weight:500;display:-webkit-box;" +
        "-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;word-break:break-word}" +
        ".sp-card-bg-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}" +
        ".sp-card-bg-file{display:none}" +
        ".sp-card-bg-actions .sp-action-btn,.sp-image-library-toolbar .sp-action-btn{display:inline-flex;align-items:center;gap:6px}" +
        ".sp-image-library,.sp-image-library-list{display:grid;gap:12px}.sp-image-library-toolbar,.sp-image-library-actions{display:flex;gap:8px;flex-wrap:wrap}" +
        ".sp-image-library-item{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px;background:var(--bg);border:1px solid var(--border);border-radius:8px}" +
        ".sp-image-library-info{display:grid;grid-template-columns:72px minmax(0,1fr);align-items:center;gap:12px;flex:1 1 260px;min-width:0}" +
        ".sp-image-library-info>img{width:72px;height:72px;object-fit:cover;border-radius:6px}.sp-image-library-details{min-width:0}" +
        ".sp-image-library-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sp-image-library-actions{margin-left:auto;max-width:100%}" +
        ".sp-image-library-status,.sp-image-library-usage{color:var(--text2);font-size:var(--text-sm);line-height:1.4}.sp-image-library-usage{margin-top:4px}" +
        ".sp-card-image-storage{color:var(--text2);font-size:.8rem;line-height:1.35}" +
        ".sp-icon-picker{position:relative}" +
        ".sp-icon-picker-input{width:100%;padding:10px 12px;padding-left:36px;background:var(--surface2);" +
        "border:1px solid var(--border);border-radius:10px;color:var(--text);font-size:var(--text-md);" +
        "font-family:inherit;box-sizing:border-box;outline:none;" +
        "transition:border-color .25s,box-shadow .25s}" +
        ".sp-icon-picker-input:focus{border-color:var(--accent);" +
        "box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-icon-picker-input::placeholder{color:var(--text3)}" +
        ".sp-icon-picker-preview{position:absolute;left:10px;top:50%;transform:translateY(-50%);" +
        "font-size:18px;color:var(--text2);pointer-events:none}" +
        ".sp-icon-picker.sp-open .sp-icon-picker-preview{top:19px}" +
        ".sp-icon-dropdown{display:none;position:absolute;left:0;right:0;top:100%;margin-top:4px;" +
        "background:var(--surface2);border:1px solid var(--border);border-radius:8px;max-height:200px;" +
        "overflow-y:auto;z-index:50;box-shadow:var(--shadow-3)}" +
        ".sp-icon-picker.sp-open .sp-icon-dropdown{display:block}" +
        ".sp-icon-option{display:flex;align-items:center;gap:10px;padding:8px 12px;" +
        "cursor:pointer;font-size:.875rem;color:var(--text);transition:background .15s}" +
        ".sp-icon-option:hover,.sp-icon-option.sp-highlighted{background:var(--accent-soft)}" +
        ".sp-icon-option.sp-active{background:var(--accent-soft)}" +
        ".sp-icon-option-icon{font-size:20px;width:24px;text-align:center;color:var(--text2);flex-shrink:0}" +
        ".sp-icon-option-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
        ".sp-icon-option--empty{color:var(--text3)}" +
        ".sp-btn-row{display:flex;gap:8px;margin-top:16px}" +
        ".sp-action-btn{padding:10px 20px;border:none;border-radius:var(--action-r);font-size:var(--text-md);" +
        "font-weight:500;cursor:pointer;font-family:inherit;" +
        "transition:background .25s,opacity .25s,box-shadow .25s}" +
        ".sp-action-btn:focus-visible{outline:none;box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-action-btn:active{opacity:.85}" +
        ".sp-delete-btn,.sp-hide-btn,.sp-cancel-btn,.sp-neutral-btn{background:var(--surface2);color:var(--text);display:inline-flex;align-items:center;gap:6px}" +
        ".sp-delete-btn:hover,.sp-hide-btn:hover,.sp-cancel-btn:hover,.sp-neutral-btn:hover{background:var(--border);color:var(--text)}" +
        ".sp-delete-btn.sp-destructive-btn{background:var(--danger);color:#fff}" +
        ".sp-delete-btn.sp-destructive-btn:hover{filter:brightness(.9)}" +
        ".sp-save-btn,.sp-primary-btn{background:var(--accent);color:#fff}" +
        ".sp-save-btn:hover,.sp-primary-btn:hover{background:var(--accent-hover)}" +
        ".sp-transfer-copy-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;" +
        "border:1px solid var(--border);background:var(--surface2);color:var(--text2);" +
        "transition:background .25s,color .25s,border-color .25s,opacity .25s}" +
        ".sp-transfer-copy-btn:hover{background:var(--border);border-color:var(--text3);color:var(--text)}" +
        ".sp-transfer-copy-btn.sp-copied{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-hover)}" +
        ".sp-transfer-copy-btn.sp-copied:hover{background:var(--accent-soft);border-color:var(--accent-hover);color:var(--accent-hover)}" +
        ".sp-edit-subpage-btn{background:var(--accent);color:#fff}" +
        ".sp-edit-subpage-btn:hover{background:var(--accent-hover)}" +
        ".sp-btn-row--save{margin-top:24px;justify-content:flex-end}" +
        ".sp-btn-row--save.sp-has-delete,.sp-btn-row--save.sp-has-secondary{justify-content:space-between}" +
        ".sp-btn-group-right{display:flex;gap:8px}" +
        ".sp-toggle-row{display:flex;align-items:center;justify-content:space-between;" +
        "min-height:36px;margin-bottom:14px}" +
        ".sp-toggle-row:last-child{margin-bottom:0}" +
        ".sp-cond-field+.sp-toggle-row{margin-top:16px}" +
        ".sp-toggle-label{font-size:.875rem;cursor:pointer}" +
        ".sp-toggle{position:relative;width:44px;height:24px;flex-shrink:0}" +
        ".sp-toggle input{opacity:0;width:0;height:0;position:absolute}" +
        ".sp-toggle-track{position:absolute;cursor:pointer;top:0;left:0;right:0;bottom:0;" +
        "background:var(--surface2);border-radius:12px;transition:background .25s,border-color .25s,box-shadow .25s;" +
        "border:1px solid var(--border)}" +
        ".sp-toggle-track:before{content:'';position:absolute;height:18px;width:18px;" +
        "left:2px;top:2px;background:#fff;border-radius:50%;transition:transform .25s;" +
        "box-shadow:0 1px 3px rgba(0,0,0,.3)}" +
        ".sp-toggle input:checked+.sp-toggle-track{background:var(--accent);border-color:var(--accent)}" +
        "#sp-set-clock-bar:checked+.sp-toggle-track{background:#0a84ff;border-color:#0a84ff}" +
        ".sp-toggle input:checked+.sp-toggle-track:before{transform:translateX(20px)}" +
        ".sp-light-tab-list{display:grid;gap:0;margin:-6px 0 18px}" +
        ".sp-light-tab-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;" +
        "gap:10px;min-height:42px;padding:5px 0}" +
        ".sp-light-tab-row:has(~.sp-light-tab-row:not([hidden])){border-bottom:1px solid rgba(255,255,255,.08)}" +
        ".sp-light-tab-row.sp-dragging{opacity:.55}" +
        ".sp-light-tab-controls{display:inline-flex;align-items:center;gap:2px;color:var(--text3)}" +
        ".sp-light-tab-drag,.sp-light-tab-move{width:28px;height:28px;border:0;background:transparent;" +
        "color:var(--text3);display:inline-flex;align-items:center;justify-content:center;border-radius:8px;" +
        "font-size:18px;line-height:1;font-family:inherit;cursor:pointer;transition:background .2s,color .2s}" +
        ".sp-light-tab-drag{cursor:grab;font-size:20px}" +
        ".sp-light-tab-row.sp-dragging .sp-light-tab-drag{cursor:grabbing}" +
        ".sp-light-tab-drag:hover,.sp-light-tab-move:hover{background:var(--surface2);color:var(--text)}" +
        ".sp-light-tab-drag:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}" +
        ".sp-light-tab-label{min-width:0;color:var(--text);font-size:.9rem;line-height:1.25;cursor:pointer}" +
        ".sp-shortcut-catalog-list{max-height:26rem;overflow:auto;margin:0}" +
        ".sp-shortcut-catalog-group-title{margin:0;padding:10px 6px 4px;color:var(--text2);font-size:.85rem;font-weight:600}" +
        ".sp-shortcut-catalog-group+.sp-shortcut-catalog-group{border-top:1px solid var(--border)}" +
        ".sp-shortcut-catalog-list .sp-light-tab-row{grid-template-columns:auto minmax(0,1fr) minmax(0,auto);" +
        "box-sizing:border-box;min-height:53px;padding:8px 6px;cursor:pointer}" +
        ".sp-shortcut-catalog-keys{color:var(--text2);font-size:.8rem;text-align:right;overflow-wrap:anywhere}" +
        ".sp-shortcut-catalog-radio{width:1.1rem;height:1.1rem;margin:0;accent-color:var(--accent);cursor:pointer}" +
        ".sp-shortcut-catalog-radio:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
        ".sp-segment{display:flex;border-radius:var(--action-r);overflow:hidden;border:1px solid var(--border);margin-bottom:14px}" +
        ".sp-segment-scroll{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none}" +
        ".sp-segment-scroll::-webkit-scrollbar{display:none}" +
        ".sp-theme-mode-segment{margin-bottom:30px}" +
        "#sp-set-on-color{margin-bottom:16px}" +
        ".sp-segment.sp-segment-scroll button{flex:1 0 auto;min-width:112px;padding-left:12px;padding-right:12px}" +
        ".sp-segment button{flex:1;padding:8px 0;background:var(--surface2);color:var(--text2);" +
        "border:none;font-size:.8rem;font-weight:500;cursor:pointer;transition:all .25s;font-family:inherit}" +
        ".sp-segment button:hover{color:var(--text)}" +
        ".sp-segment button.active{background:var(--accent);color:#fff}" +
        ".sp-segment[role='tablist'] button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}" +
        ".sp-brightness-mode-segment{margin-bottom:28px}" +
        ".sp-screensaver-mode{margin-bottom:24px}" +
        ".sp-clock-brightness-field{margin:18px 0 22px}" +
        ".sp-clock-brightness-field>.sp-toggle-row{padding:12px 0}" +
        ".sp-cond-field{padding:0 0 4px;display:none}" +
        ".sp-cond-field.sp-visible{display:block}" +
        ".sp-action-confirm-section.sp-visible{margin-bottom:28px}" +
        ".sp-cond-field.sp-climate-settings-gap.sp-visible{margin-bottom:24px}" +
        ".sp-disclosure{border:1px solid var(--border);border-radius:8px;background:rgba(255,255,255,.02);margin-top:4px}" +
        ":is(.sp-disclosure,.sp-app-subpage-settings,[data-sp-card-primary]:has(>.sp-disclosure))+.sp-disclosure{margin-top:14px}" +
        ".sp-field.sp-shortcut-settings{margin-bottom:14px}" +
        ".sp-shortcut-settings fieldset.sp-segment{margin-inline:0;padding:0;min-width:0}" +
        ".sp-disclosure-button{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;" +
        "padding:12px 14px;background:transparent;border:0;color:var(--text);font:inherit;font-size:.875rem;font-weight:500;cursor:pointer;text-align:left}" +
        ".sp-disclosure-button:hover{background:rgba(255,255,255,.03)}" +
        ".sp-disclosure-button:focus-visible{outline:none;box-shadow:0 0 0 2px var(--accent-soft) inset}" +
        ".sp-disclosure-header-right{display:inline-flex;align-items:center;gap:10px;margin-left:auto}" +
        ".sp-disclosure-badge{display:inline-flex;align-items:center;gap:7px;min-height:22px;padding:0 10px 0 9px;" +
        "border-radius:999px;background:rgba(48,164,108,.16);color:#30a46c;font-size:.66rem;font-weight:500;" +
        "text-transform:uppercase;letter-spacing:.04em;line-height:1;white-space:nowrap}" +
        ".sp-disclosure-badge-dot{width:7px;height:7px;border-radius:999px;background:#30a46c;flex-shrink:0}" +
        ".sp-disclosure.sp-open .sp-disclosure-badge,.sp-disclosure-badge.sp-hidden{display:none}" +
        ".sp-disclosure-chevron{display:inline-flex;width:20px;height:20px;color:var(--text3);transition:transform .25s ease;flex-shrink:0}" +
        ".sp-disclosure-chevron svg{width:100%;height:100%}" +
        ".sp-disclosure-body{display:none;padding:15px 14px 14px}" +
        ".sp-shortcut-card-settings .sp-disclosure-body{padding-bottom:24px}" +
        ".sp-disclosure-body.sp-weather-source-fields{padding-bottom:28px}" +
        ".sp-media-card-settings .sp-disclosure-body{padding:14px}" +
        ".sp-app-subpage-settings .sp-disclosure-body{padding:8px 14px 10px}" +
        ".sp-app-subpage-settings .sp-disclosure-body>.sp-field{margin-bottom:12px}" +
        ".sp-app-subpage-settings .sp-toggle-row{margin-bottom:0}" +
        ".sp-app-subpage-settings .sp-input[type=search]{margin-block:8px 12px}" +
        ".sp-app-subpage-settings .sp-light-tab-list{margin:0}" +
        ".sp-app-subpage-shortcut-actions{border-top:1px solid var(--border);padding:12px 0 10px}" +
        ".sp-app-subpage-folder-list{border-top:1px solid var(--border);padding-top:8px;margin-top:4px}" +
        ".sp-disclosure.sp-open .sp-disclosure-chevron{transform:rotate(180deg)}" +
        ".sp-disclosure.sp-open .sp-disclosure-body{display:block}" +
        ".sp-schedule-times.sp-hidden{display:none}" +
        "#sp-set-schedule-actions{margin-top:28px}" +
        ".sp-info-panel{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;margin-bottom:16px;" +
        "background:var(--accent-soft);border:1px solid rgba(92,115,231,.22);border-radius:10px;" +
        "color:var(--text2);font-size:.82rem;line-height:1.35}" +
        ".sp-field>.sp-info-panel{margin:10px 0 0}" +
        "#sp-ai-layout-access-description{margin:0 0 12px;color:var(--text)}" +
        ".sp-mcp-setup,.sp-mcp-prompt{display:grid;min-width:0;gap:10px}" +
        ".sp-mcp-setup>.sp-disclosure{margin-top:0}.sp-mcp-prompt>.sp-save-btn{justify-self:start}" +
        ".sp-mcp-prompt>.sp-textarea{margin:0;min-height:0;field-sizing:content;resize:none}" +
        ".sp-mcp-field{display:flex;flex-wrap:wrap;align-items:center;gap:12px}" +
        ".sp-mcp-field .sp-input{flex:1 1 13rem;min-width:0;margin:0;font-family:ui-monospace,monospace}" +
        ".sp-mcp-status{margin:0;color:var(--text2);font-size:var(--text-sm);line-height:1.4}" +
        ".sp-mcp-status:empty{display:none}" +
        "#sp-mcp-guide{justify-self:start;color:var(--accent-hover);font-size:var(--text-sm);font-weight:600;text-underline-offset:3px}" +
        ".sp-mcp-review{color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:12px;" +
        "max-width:min(32rem,calc(100% - 3rem));padding:20px}.sp-mcp-review::backdrop{background:#0008}" +
        ".sp-mcp-review button{margin:12px 8px 0 0}.sp-mcp-review ul{padding-inline-start:24px}" +
        ".sp-info-panel .mdi{font-size:18px;color:var(--accent);line-height:1.1;flex:0 0 auto;margin-top:1px}" +
        ".sp-info-panel a{color:var(--accent);font-weight:600;text-decoration:none}" +
        ".sp-info-panel a:hover{text-decoration:underline}" +
        "#sp-ha-artwork-endpoint-status code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}" +
        ".sp-reset-backup-info{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center}" +
        ".sp-reset-backup-info .sp-action-btn{white-space:nowrap}" +
        "@media(max-width:480px){.sp-reset-backup-info{grid-template-columns:auto minmax(0,1fr)}" +
        ".sp-reset-backup-info .sp-action-btn{grid-column:2;justify-self:end}}" +
        ".sp-reset-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap)}" +
        ".sp-reset-option{display:flex;flex-direction:column;gap:6px;min-width:0;margin:0;padding:20px;background:var(--bg)}" +
        ".sp-reset-option h4{margin:0;color:var(--text);font-size:.95rem;font-weight:600}" +
        ".sp-reset-option p{margin:0 0 6px;color:var(--text2);font-size:.875rem;line-height:1.5}" +
        ".sp-reset-option .sp-backup-btn{flex:0 0 auto;align-self:flex-start;margin-top:auto}" +
        "@media(max-width:600px){.sp-reset-options{grid-template-columns:minmax(0,1fr)}}" +
        ".sp-panel-name-row{display:flex;align-items:center;gap:12px}" +
        ".sp-panel-name-row .sp-input{flex:1;min-width:0;margin:0}" +
        ".sp-panel-name-row .sp-fw-btn{flex:none;white-space:nowrap;margin:0}" +
        "#sp-panel-name-info{margin:16px 0 0;overflow-wrap:anywhere;min-width:0;align-items:center}" +
        "#sp-panel-name-info .mdi{margin-top:0}" +
        "#sp-panel-name-info>span:last-child{min-width:0}" +
        "#sp-panel-name-info code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:1em}" +
        ".sp-range-row{display:flex;align-items:center;gap:12px;margin-bottom:16px}" +
        ".sp-range-row:last-child{margin-bottom:0}" +
        ".sp-range{flex:1;height:4px;-webkit-appearance:none;appearance:none;background:var(--surface2);" +
        "border-radius:2px;outline:none}" +
        ".sp-range::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;" +
        "border-radius:50%;background:var(--accent);cursor:pointer;" +
        "box-shadow:0 1px 4px rgba(0,0,0,.3)}" +
        ".sp-range::-moz-range-thumb{width:18px;height:18px;border-radius:50%;" +
        "background:var(--accent);cursor:pointer;border:none;" +
        "box-shadow:0 1px 4px rgba(0,0,0,.3)}" +
        ".sp-range-val{min-width:42px;text-align:right;font-size:.8rem;color:var(--text2);" +
        "font-variant-numeric:tabular-nums}" +
        ".sp-color-row{display:flex;align-items:center;gap:8px;margin-bottom:16px}" +
        ".sp-color-row:last-child{margin-bottom:0}" +
        ".sp-color-swatch{width:40px;height:38px;border-radius:8px;border:1px solid var(--border);" +
        "cursor:pointer;flex-shrink:0;position:relative;overflow:hidden;transition:border-color .25s}" +
        ".sp-color-swatch:hover{border-color:var(--accent)}" +
        ".sp-color-swatch input{position:absolute;inset:-8px;width:calc(100% + 16px);" +
        "height:calc(100% + 16px);cursor:pointer;opacity:0}" +
        ".sp-color-row .sp-input{flex:1}" +

        COLOR_SWATCH_STYLES +
        ".sp-card-color-editor{display:flex;flex-direction:column;gap:24px}" +
        ".sp-card-color-editor .sp-field{margin-bottom:0}" +
        ".sp-card-color-editor .sp-segment{margin-bottom:16px}" +
        ".sp-shortcut-card-settings .sp-card-color-editor .sp-segment{margin-bottom:0}" +
        ".sp-shortcut-card-settings .sp-card-color-editor .sp-segment+.sp-card-color-presets{margin-top:16px}" +
        ".sp-card-color-header{position:relative}" +
        ".sp-disclosure.sp-open .sp-card-color-header .sp-disclosure-button{gap:56px}" +
        ".sp-disclosure:not(.sp-open) .sp-card-color-header .sp-card-header-action{display:none}" +
        ".sp-card-color-header .sp-card-header-action{position:absolute;right:46px;top:50%;transform:translateY(-50%);margin-right:0}" +
        ".sp-number-row{display:flex;align-items:center;gap:8px;margin-bottom:16px}" +
        ".sp-number-row:last-child{margin-bottom:0}" +
        ".sp-number{width:80px;padding:10px 12px;background:var(--surface2);border:1px solid var(--border);" +
        "border-radius:8px;color:var(--text);font-size:.875rem;font-family:inherit;text-align:center;" +
        "outline:none;box-sizing:border-box;transition:border-color .25s,box-shadow .25s}" +
        ".sp-number:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-number-unit{font-size:.85rem;color:var(--text2)}" +
        ".sp-apply-bar{padding:var(--gap);text-align:center}" +
        ".sp-apply-btn{background:var(--accent);color:#fff;border:none;border-radius:var(--action-r);" +
        "padding:12px 28px;font-size:var(--text-md);font-weight:600;cursor:pointer;" +
        "font-family:inherit;transition:background .25s,opacity .25s,box-shadow .25s}" +
        ".sp-apply-btn:hover{background:var(--accent-hover)}" +
        ".sp-apply-btn:focus-visible{outline:none;box-shadow:0 0 0 3px var(--accent-soft)}" +
        ".sp-apply-btn:active{opacity:.85}" +
        ".sp-apply-btn:disabled{opacity:.4;cursor:not-allowed}" +
        ".sp-apply-note{font-size:var(--text-xs);color:var(--text3);margin-top:8px}" +
        ".sp-empty{text-align:center;padding:24px;color:var(--text2);font-size:var(--text-md);line-height:1.4;" +
        "border:1px dashed var(--border);border-radius:var(--radius);background:rgba(255,255,255,.02)}" +
        ".sp-ctx-menu{position:fixed;z-index:200;background:var(--surface);border:1px solid var(--border);" +
        "border-radius:var(--radius);padding:4px 0;min-width:160px;box-shadow:var(--shadow-3);" +
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
        ".sp-ctx-colours>.sp-card-color-presets{margin:4px 14px 10px}" +
        ".sp-ctx-item{display:flex;align-items:center;gap:10px;padding:8px 14px;" +
        "cursor:pointer;font-size:.8rem;color:var(--text);transition:background .15s;white-space:nowrap}" +
        ".sp-ctx-item:hover{background:var(--accent-soft)}" +
        ".sp-ctx-item .mdi{font-size:16px;width:18px;text-align:center;color:var(--text2)}" +
        ".sp-ctx-item.sp-ctx-danger{color:var(--danger)}" +
        ".sp-ctx-item.sp-ctx-danger .mdi{color:var(--danger)}" +
        ".sp-ctx-divider{height:1px;background:var(--border);margin:4px 0}" +
        ".sp-ctx-sub{position:relative}" +
        ".sp-ctx-sub-trigger{position:relative;padding-right:34px}" +
        ".sp-ctx-sub-trigger[aria-expanded=true],.sp-ctx-sub-trigger:focus-visible{background:var(--accent-soft)}" +
        ".sp-ctx-sub-trigger:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}" +
        ".sp-ctx-sub-trigger::after{content:'\\F0142';font-family:var(--sp-icon-font);position:absolute;right:10px;top:50%;transform:translateY(-50%);font-size:14px;opacity:.5;pointer-events:none}" +
        ".sp-ctx-submenu{display:none;position:fixed;background:var(--surface);" +
        "border:1px solid var(--border);border-radius:var(--radius);padding:4px 0;min-width:160px;" +
        "box-shadow:var(--shadow-3);z-index:201}" +
        ".sp-banner{position:fixed;z-index:270;display:none;pointer-events:none;box-sizing:border-box;" +
        "left:max(var(--gap),env(safe-area-inset-left));right:max(var(--gap),env(safe-area-inset-right));" +
        "bottom:max(var(--gap),env(safe-area-inset-bottom));max-width:24rem;" +
        "grid-template-columns:auto minmax(0,1fr);align-items:start;gap:12px;padding:14px var(--gap);" +
        "background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:var(--radius);" +
        "box-shadow:var(--shadow-3);font-size:var(--text-md);font-weight:500;line-height:1.5;overflow-wrap:anywhere}" +
        ".sp-banner::before{content:'';width:8px;height:8px;margin:calc(.75em - 4px) 4px 0;" +
        "border-radius:50%;background:var(--toast-accent);box-shadow:0 0 0 4px var(--toast-tint)}" +
        ".sp-banner.sp-success{display:grid;--toast-accent:#3dd68c;--toast-tint:rgba(16,185,129,.16)}" +
        ".sp-banner.sp-warning{display:grid;--toast-accent:#f9b44e;--toast-tint:rgba(234,179,8,.16)}" +
        ".sp-banner.sp-error{display:grid;--toast-accent:#f66f81;--toast-tint:rgba(244,63,94,.16)}" +
        ".sp-banner.sp-offline{display:grid;--toast-accent:var(--accent-hover);--toast-tint:var(--accent-soft)}" +
        // Leave room for the 60px support button and its 28px bottom margin on narrow screens.
        "@media(max-width:650px){body:has(.sp-support-btn:not(.sp-support-hidden)) .sp-banner{" +
        "bottom:max(calc(88px + var(--gap)),env(safe-area-inset-bottom))}}" +
        "@media(prefers-reduced-motion:no-preference){.sp-banner{animation:fadeIn .18s ease-out}}" +
        ".sp-backup-btns{display:flex;gap:8px}" +
        ".sp-companion-status{display:flex;align-items:center;gap:8px;margin:0 0 16px;color:var(--text2);font-size:.86rem}.sp-companion-status::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--text3);flex:0 0 auto}.sp-companion-status.sp-companion-status-connected{color:var(--success)}.sp-companion-status.sp-companion-status-connected::before{background:var(--success);box-shadow:0 0 0 3px rgba(48,164,108,.16)}" +
        ".sp-companion-details{display:grid;gap:12px}.sp-companion-details .sp-companion-instructions{margin:0}" +
        ".sp-companion-code-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}" +
        ".sp-companion-code{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto repeat(4,minmax(0,1fr));gap:clamp(2px,1vw,6px);" +
        "align-items:center;width:min(100%,380px);color:var(--text);font:600 clamp(1rem,5vw,1.5rem)/1 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:all}" +
        ".sp-companion-code:not(:has(.sp-companion-code-dash)){grid-template-columns:repeat(4,minmax(0,1fr));width:min(100%,190px)}" +
        ".sp-companion-code-letter{display:grid;place-items:center;aspect-ratio:4/5;border:1px solid #66666e;border-radius:clamp(5px,1.6vw,10px);background:var(--bg)}" +
        ".sp-companion-code-dash{color:var(--text2);text-align:center}" +
        ".sp-companion-copy{flex-shrink:0}.sp-companion-copy-feedback{font-size:var(--text-sm);color:var(--text2)}.sp-companion-copy-feedback:empty{display:none}" +
        ".sp-companion-actions{display:flex;flex-wrap:wrap;gap:8px}" +
        ".sp-backup-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;" +
        "padding:10px 16px;border:1px solid var(--border);border-radius:var(--action-r);font-size:.8rem;font-weight:500;" +
        "cursor:pointer;font-family:inherit;transition:all .25s;background:var(--surface2);" +
        "color:var(--text)}" +
        ".sp-backup-btn:hover{background:var(--border);border-color:var(--text3)}" +
        ".sp-backup-btn .mdi{font-size:16px}" +
        ".sp-sun-info{font-size:.8rem;color:var(--text2);padding:8px 12px;margin-top:12px;background:var(--surface2);" +
        "border-radius:8px;text-align:center;display:none}" +
        ".sp-sun-info.sp-visible{display:block}" +
        ".sp-field-hint{font-size:.75rem;color:var(--text2);margin-top:6px;margin-bottom:16px}" +
        ".sp-fw-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;margin-bottom:12px}" +
        ".sp-fw-info-row{min-height:28px;margin-bottom:8px}" +
        ".sp-fw-overview{margin-bottom:0}" +
        ".sp-fw-subpanels{display:grid;gap:12px}" +
        ".sp-fw-subpanels .sp-disclosure{margin-top:0;background:var(--surface)}" +
        ".sp-fw-subpanels .sp-disclosure+.sp-disclosure{margin-top:0}" +
        ".sp-fw-subpanels .sp-disclosure-body{padding:18px 14px 16px}" +
        ".sp-fw-subpanels .sp-toggle-row:last-child{margin-bottom:0}" +
        ".sp-fw-version{font-size:.875rem;color:var(--text)}" +
        ".sp-fw-label{font-size:.875rem;color:var(--text2)}" +
        ".sp-fw-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-left:auto}" +
        ".sp-fw-actions-full{justify-content:flex-end;margin:14px 0 0}" +
        ".sp-fw-previous-actions{display:flex;justify-content:flex-end;margin-top:12px}" +
        ".sp-fw-status{font-size:.8rem;color:var(--text2);line-height:1.4;margin:8px 0 0;text-align:right}" +
        ".sp-fw-status:empty{display:none}" +
        ".sp-fw-status.sp-update-available{color:#3dd68c}" +
        ".sp-fw-status.sp-update-installing{color:#f9b44e}" +
        ".sp-fw-status.sp-update-installing::before{content:'';display:inline-block;width:.8em;height:.8em;margin-inline-end:.45em;vertical-align:baseline;border:.13em solid currentColor;border-inline-end-color:transparent;border-radius:50%}" +
        "@media(prefers-reduced-motion:no-preference){.sp-fw-status.sp-update-installing::before{animation:sp-fw-spin .8s linear infinite}}" +
        "@keyframes sp-fw-spin{to{transform:rotate(360deg)}}" +
        ".sp-fw-status.sp-update-error{color:var(--danger)}" +
        ".sp-fw-status a{color:inherit;text-decoration:underline;text-underline-offset:2px}" +
        ".sp-fw-btn{background:var(--surface2);color:var(--text);border:1px solid var(--border);" +
        "border-radius:var(--action-r);padding:8px 14px;font-size:.875rem;font-weight:500;cursor:pointer;" +
        "font-family:inherit;transition:all .25s;white-space:nowrap}" +
        ".sp-fw-btn:hover{background:var(--border);border-color:var(--text3)}" +
        ".sp-fw-btn:disabled{opacity:.4;cursor:not-allowed}" +
        ".sp-fw-btn.sp-fw-btn-busy{background:rgba(35,37,43,.5);color:#8a8d94;" +
        "border-color:rgba(74,77,84,.45);border-radius:999px;padding:8px 28px;opacity:1}" +
        ".sp-fw-btn.sp-fw-btn-busy:hover{background:rgba(35,37,43,.5);border-color:rgba(74,77,84,.45)}" +
        ".sp-btn-label-row{display:flex;align-items:last baseline;gap:4px;width:100%;overflow:hidden;position:relative;z-index:1}" +
        ".sp-btn-label-row .sp-btn-label{flex:0 1 auto;min-width:0}" +
        ".sp-btn-label-row:has(>.sp-subpage-badge){align-items:flex-end}" +
        ".sp-subpage-badge{font-size:var(--btn-label);line-height:1.35;color:#fff;flex-shrink:0;" +
        "display:inline-block;text-align:center;width:1.35em;height:1.35em;" +
        "cursor:pointer;padding:0;background:transparent;text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 2px rgba(0,0,0,.65)}" +
        "@media(hover:hover){.sp-btn:not(:hover,:focus-within) .sp-subpage-badge:not(.sp-back-badge){opacity:0}}" +
        ".sp-btn-label-row:has(>.sp-subpage-badge:only-child){justify-content:flex-start}" +
        ".sp-btn[data-icon-size=large] .sp-btn-label{display:none}" +
        ".sp-btn:has(>.sp-resize-handle) .sp-subpage-badge{margin-right:max(0px,calc(36px + var(--resize-handle-offset,2px) - var(--btn-pad)))}" +
        ".sp-hide-subpage-chevrons .sp-subpage-badge{display:none}" +
        "@media(max-width:768px){" +
        ":root{--gap:12px}" +
        "#sp-app{max-width:100%}" +
        ".sp-header{padding:0 12px;height:48px}" +
        ".sp-brand{font-size:.875rem}" +
        ".sp-tab{padding:0 12px;font-size:.8rem}" +
        ".sp-tab-docs{margin-left:4px;padding-left:18px}" +
        ".sp-wrap{padding-left:0;padding-right:0}" +
        ".sp-screen{box-sizing:border-box;width:100%;max-width:100%}" +
        ".sp-hint{padding-left:var(--gap);padding-right:var(--gap);line-height:1.35}" +
        ".card{padding:16px}" +
        ".card-header{margin:-16px -16px 0 -16px;padding:16px 16px 0 16px}" +
        ".card-body{padding-top:14px}" +
        ".sp-config{padding:var(--gap)}" +
        "#sp-settings .sp-config,#sp-device .sp-config{padding-bottom:6px}" +
        "#sp-settings .sp-apply-bar,#sp-device .sp-apply-bar{padding-top:6px;padding-bottom:max(var(--gap),env(safe-area-inset-bottom))}" +
        "}" +
        "@media(max-width:480px){" +
        ":root{--gap:10px}" +
        ".sp-header{padding:0 10px}" +
        ".sp-brand{margin-right:4px}" +
        ".sp-nav{min-width:0;flex:1;justify-content:flex-end}" +
        ".sp-tab{padding:0 6px;font-size:.7rem}" +
        ".sp-tab-docs{display:none}" +
        ".sp-tab{padding:0 4px;font-size:.75rem}" +
        ".sp-tab-docs{margin-left:2px;padding-left:10px;gap:4px}" +
        ".sp-settings-status-header{margin:40px 2px 12px}" +
        ".sp-config>.sp-settings-status-header:first-child,.sp-config>.sp-connectors-section:first-child{margin-top:12px}" +
        ".card{border-radius:10px;margin-bottom:10px}" +
        ".card-header{min-height:56px;box-sizing:border-box}" +
        ".sp-field{margin-bottom:22px}" +
        "#sp-set-schedule-actions{margin-top:22px}" +
        ".sp-toggle-row{gap:16px}" +
        ".sp-toggle-label{min-width:0;line-height:1.35}" +
        ".sp-range-row{gap:10px}" +
        ".sp-action-btn{padding:10px 14px}" +
        ".sp-btn-row{flex-wrap:wrap}" +
        ".sp-btn-row--save,.sp-btn-row--save.sp-has-delete{justify-content:flex-start}" +
        ".sp-btn-group-right{margin-left:auto}" +
        ".sp-color-row{flex-wrap:wrap}" +
        ".sp-backup-btns{flex-direction:column}" +
        ".sp-fw-row{flex-direction:column;align-items:flex-start;gap:12px}" +
        ".sp-fw-actions{width:100%;margin-left:0;justify-content:flex-start;flex-wrap:wrap}" +
        ".sp-fw-status{text-align:left}" +
        ".sp-fw-actions .sp-fw-btn,.sp-fw-previous-actions .sp-fw-btn{width:100%}" +
        "}";
}
