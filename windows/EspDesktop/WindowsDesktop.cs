using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EspDesktop.Core;
using Microsoft.CSharp.RuntimeBinder;
using static EspDesktop.Core.Protocol;

namespace EspDesktop;

internal sealed record StartApp(string Id, string Name, string Target, string? Executable, string? IRacingInstall = null);
internal sealed class WindowsDesktop(LocalSettings settings, ObsConnection? obs = null) : IDesktop, IDisposable
{
    // Older panels reserve this identifier for the file manager's live folders.
    public const string ExplorerId = "com.apple.finder";
    private static string ExplorerExe => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
    private static readonly string[] Browsers = ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "vivaldi.exe", "opera.exe"];
    private static readonly StartApp Explorer = new(ExplorerId, "File Explorer", "", ExplorerExe);
    private readonly SystemMetrics metrics = new();
    private readonly CoughButton cough = new(Audio.MuteDefaultInputForCough, Audio.RestoreCoughInputs);
    private readonly SemaphoreSlim shortcutReplay = new(1, 1);
    private Dictionary<string, object?>? latestMetrics;
    private long lastMetricsAt;
    private StartApp[] apps = [Explorer];
    private CatalogueItem[] audioInputs = [];
    private string? cachedAddressBar;
    private nint cachedBrowserWindow;
    private Task<(nint Window, string? Address)>? browserRead;
    private Task? windowFocusRequest;
    private long browserReadAt;
    private bool reportedLocked;
    private bool? displayAwake;
    public IReadOnlyList<StartApp> Apps => apps;
    public int CatalogueRevision { get; private set; }
    public bool CompanionUpdateAvailable { get; private set; }

    public void SetCompanionUpdateAvailable(bool available)
    {
        if (CompanionUpdateAvailable == available) return;
        CompanionUpdateAvailable = available;
        Changed();
    }
    public int ObsCatalogueRevision { get; private set; }
    public bool ShortcutsEnabled => settings.Shortcuts;
    public bool SupportsObs => obs != null;
    public IEnumerable<CatalogueItem> ObsCatalogue(uint capability) => obs?.Catalogue(capability) ?? [];
    public event Action<string>? ShortcutFailed;
    public (bool Locked, bool? DisplayAwake) SessionState => (reportedLocked || !InputSession.IsDefaultInputDesktop(), displayAwake);

    public void SessionChanged(bool locked)
    {
        reportedLocked = locked;
        if (locked)
        {
            cough.ReleaseAll();
            obs?.AbandonCoughs();
        }
    }

    public void DisplayChanged(bool awake)
    {
        displayAwake = awake;
        if (!awake)
        {
            cough.ReleaseAll();
            obs?.AbandonCoughs();
        }
    }

    public void Suspend() => cough.ReleaseAll();
    public void Dispose() => cough.Dispose();
    public void Changed() => CatalogueRevision++;
    public void ObsChanged() => ObsCatalogueRevision++;
    public bool Allowed(StartApp app) => settings.AllApps || settings.AllowedApps.Contains(app.Id);

    public async Task Refresh()
    {
        var scanned = await Sta.Run(ScanApps);
        if (scanned.Length > 1 || apps.Length == 1) apps = scanned;
        Changed();
    }

    // The panel caps its picker while keeping icons eligible for configured cards.
    public IReadOnlyList<CatalogueItem> Catalogue() =>
        settings.Folders.Select(f => new CatalogueItem(f.Id, CatalogueLabel(f.Label)))
        .Concat(apps.Where(Allowed).Select(a => new CatalogueItem(a.Id, CatalogueLabel(a.Name))))
        .Concat(audioInputs).ToArray();

    private const int StarterSize = 7;
    private const int ShortcutPageSize = 24;
    private const int ShortcutIndexSize = 32;
    private const int ShortcutIndexLimit = ShortcutIndexSize * 32;
    private static readonly JsonSerializerOptions ShortcutJsonOptions = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private IEnumerable<(StartApp App, WindowsPresets.Template Template)> ShortcutApps()
    {
        if (!ShortcutsEnabled) yield break;
        foreach (var app in apps.Where(Allowed))
            if (WindowsPresets.For(app.Executable, app.Target) is { } template)
                yield return (app, template);
    }

    private static string PresetLabel(StartApp app) => Bound(CatalogueLabel(app.Name), 48);

    private static object[] Presets(IEnumerable<WindowsPresets.Preset> presets) =>
        presets.Select(p => (object)new { id = p.Id, label = p.Label, shortcut = p.DisplayShortcut, icon = p.Icon, group = p.Group }).ToArray();

    private static string StarterDefinition(StartApp app, WindowsPresets.Template template)
    {
        var starter = template.Shortcuts.Take(StarterSize).ToArray();
        var defaults = template.DefaultShortcutIds ?? starter.Select(preset => preset.Id).ToArray();
        return JsonSerializer.Serialize(new
        {
            version = 1, appId = app.Id, label = PresetLabel(app), catalog = false, defaultShortcutIds = defaults,
            shortcuts = Presets(starter)
        }, ShortcutJsonOptions);
    }

    public IEnumerable<string> Definitions() =>
        ShortcutApps().Select(entry => StarterDefinition(entry.App, entry.Template));

    public (string? Json, bool Complete) ShortcutPage(string appId, uint page)
    {
        if (appId == "index")
        {
            var applications = ShortcutApps().Take(ShortcutIndexLimit).Skip((int)page * ShortcutIndexSize)
                .Take(ShortcutIndexSize + 1).Select(entry => new { appId = entry.App.Id, label = PresetLabel(entry.App) }).ToArray();
            return (JsonSerializer.Serialize(new { shortcutPlatform = "windows", applications = applications.Take(ShortcutIndexSize) }),
                applications.Length <= ShortcutIndexSize);
        }

        var entry = ShortcutApps().FirstOrDefault(entry => entry.App.Id == appId);
        if (entry.App is null) return (null, true);
        var (app, template) = entry;
        if (page == 0) return (StarterDefinition(app, template), template.Shortcuts.Length <= StarterSize);

        var start = StarterSize + ((int)page - 1) * ShortcutPageSize;
        if (start >= template.Shortcuts.Length) return (null, true);
        var expanded = template.Shortcuts.Skip(start).Take(ShortcutPageSize);
        return (JsonSerializer.Serialize(new { appId, shortcuts = Array.Empty<object>(), moreShortcuts = Presets(expanded) }, ShortcutJsonOptions),
            start + ShortcutPageSize >= template.Shortcuts.Length);
    }

    public async Task<string> Invoke(JsonElement message, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        try { return await Perform(message, token); }
        catch (Exception e) when (IsShellFailure(e)) { return "failed"; }
    }

    private async Task<string> Perform(JsonElement message, CancellationToken token)
    {
        if (SessionState.Locked) return "not_allowed";
        if (Text(message, "kind") == "url")
        {
            var url = SafeActions.WebUrl(Text(message, "encodedUrl"));
            if (url is null) return "not_allowed";
            return OpenWebsite(url, Text(message, "urlOpenBehavior") == "new_window") ? "opened" : "failed";
        }

        var id = Text(message, "actionId");
        if (id.StartsWith("obs.", StringComparison.Ordinal))
            return obs != null && await obs.Select(id, () => SessionState.Locked, token) ? "performed" : "not_allowed";
        if (id.StartsWith("window.", StringComparison.Ordinal))
        {
            if (!ShortcutsEnabled || !WindowsWindowActions.Supported) return "not_allowed";
            if (id == WindowsWindowActions.Maximize || WindowsWindowActions.Strokes(id) is not null)
                return await PerformWindowAction(id, token);
            return "not_allowed";
        }
        if (id == "shortcut.command+control+q")
            return ShortcutsEnabled && LockWorkStation() ? "performed" : "not_allowed";
        if (id.StartsWith("shortcut.", StringComparison.Ordinal))
        {
            if (!ShortcutsEnabled || SafeActions.ShortcutStrokes(id) is not { } strokes) return "not_allowed";
            return await ReplayShortcut(id, Text(message, "appId"), strokes, token);
        }

        if (id.StartsWith("folder.", StringComparison.Ordinal))
        {
            var folder = settings.Folders.Find(f => f.Id == id);
            if (folder is null) return "not_allowed";
            if (!Directory.Exists(folder.Path)) return "not_found";
            var same = Text(message, "folderOpenBehavior") == "same_window";
            var existingWindow = same ? FindExplorerWindow() : 0;
            if (existingWindow != 0 && WithExplorerWindow(existingWindow, w =>
            {
                token.ThrowIfCancellationRequested();
                if (SessionState.Locked) return false;
                w.Navigate2(folder.Path);
                return true;
            }, false))
            {
                RequestWindowFocus(existingWindow, token);
                return "opened";
            }
            token.ThrowIfCancellationRequested();
            if (SessionState.Locked) return "not_allowed";
            return Start(ExplorerExe, "/n,", folder.Path) ? "opened" : "failed";
        }

        if (id is ConferenceControls.TeamsEnd or ConferenceControls.ZoomLeave or ConferenceControls.MeetLeave)
            return await Sta.Run(() => LeaveConference(id, token)) ? "performed" : "not_allowed";

        var selected = apps.FirstOrDefault(a => a.Id == id && Allowed(a));
        if (selected is null) return "not_allowed";
        return await ActivateApplication(selected, token);
    }

    private const int ShowMaximized = 3;
    private const int ShowRestored = 9;

    private async Task<string> PerformWindowAction(string id, CancellationToken token)
    {
        await shortcutReplay.WaitAsync(token);
        try
        {
            var window = InputSession.GetForegroundWindow();
            if (SessionState.Locked || !ShortcutsEnabled || window == 0 || !InputSession.IsDefaultInputDesktop())
                return "not_allowed";
            // Win+Up can move a previously snapped window into a corner.
            if (id == WindowsWindowActions.Maximize)
            {
                token.ThrowIfCancellationRequested();
                var maximize = !IsZoomed(window);
                if (InputSession.GetForegroundWindow() != window ||
                    !ShowWindowAsync(window, maximize ? ShowMaximized : ShowRestored))
                    return "failed";

                // Keep the replay lock until Windows has applied the asynchronous change.
                var started = Stopwatch.GetTimestamp();
                while (IsWindowVisible(window))
                {
                    if (IsZoomed(window) == maximize) return "performed";
                    if (Stopwatch.GetElapsedTime(started) >= TimeSpan.FromMilliseconds(750)) break;
                    await Task.Delay(20, token);
                }
                return "failed";
            }
            if (WindowsWindowActions.Strokes(id) is not { } strokes) return "not_allowed";
            if (id == "window.windows.browser-fullscreen" &&
                Path.GetFileName(ReadWindow(window).Executable)?.ToLowerInvariant() is not ("msedge.exe" or "chrome.exe" or "firefox.exe" or "brave.exe"))
                return "not_allowed";

            for (var index = 0; index < strokes.Length; index++)
            {
                if (index > 0) await Task.Delay(40, token);
                token.ThrowIfCancellationRequested();
                if (SessionState.Locked || !ShortcutsEnabled || !InputSession.Replay(window, strokes[index]))
                {
                    ShortcutFailed?.Invoke("Windows couldn’t run the window action. Bring the window to the front and release any held keys.");
                    return "failed";
                }
            }
            return "performed";
        }
        finally { shortcutReplay.Release(); }
    }

    private bool LeaveConference(string id, CancellationToken token)
    {
        bool Allowed() => !token.IsCancellationRequested && !SessionState.Locked;
        try
        {
            if (!Allowed()) return false;
            var window = InputSession.GetForegroundWindow();
            var executable = Path.GetFileName(ReadWindow(window).Executable);
            if (id == ConferenceControls.ZoomLeave && string.Equals(executable, "Zoom.exe", StringComparison.OrdinalIgnoreCase))
                return ConferenceCall.TryLeaveZoom(window, Allowed);
            bool StillForeground() => Allowed() && InputSession.GetForegroundWindow() == window;
            if (id == ConferenceControls.TeamsEnd && ConferenceControls.IsTeams(executable))
                return ConferenceCall.TryLeaveTeams(window, StillForeground);
            if (id == ConferenceControls.MeetLeave && executable is not null &&
                (executable.Equals("chrome.exe", StringComparison.OrdinalIgnoreCase) ||
                 executable.Equals("msedge.exe", StringComparison.OrdinalIgnoreCase)))
                return ConferenceCall.TryLeaveMeet(window, StillForeground);
            return false;
        }
        catch (Exception error) when (error is ElementNotAvailableException or ElementNotEnabledException || IsShellFailure(error))
        {
            // The foreground window or its automation provider can disappear mid-query.
            return false;
        }
    }

    private async Task<string> ReplayShortcut(string id, string target, ushort[][] strokes, CancellationToken token)
    {
        // A second display can invoke a shortcut while the first sends a sequence.
        await shortcutReplay.WaitAsync(token);
        try
        {
            var scoped = id.StartsWith(SafeActions.ScopedShortcutPrefix, StringComparison.Ordinal);
            if (scoped && (target.Length == 0 || !apps.Any(app => app.Id == target && Allowed(app))))
                return "not_allowed";
            var window = InputSession.GetForegroundWindow();
            var identity = ReadWindow(window);
            var app = Identify(identity);
            // The request never chooses a window or changes focus. The preset's
            // app ID must match the window Windows has already put in front.
            if (scoped && app?.Id != target)
            {
                ShortcutFailed?.Invoke("Bring the preset’s app to the front and try again.");
                return "not_found";
            }
            if (app is null || !Allowed(app) || (app.Id == ExplorerId && !IsExplorerWindow(window))) return "not_allowed";
            if (app.IRacingInstall is { } install && !WindowsPresets.IsIRacingSimulator(install, identity.Executable))
            {
                ShortcutFailed?.Invoke("Bring the iRacing simulator to the front and try again.");
                return "not_found";
            }
            for (var i = 0; i < strokes.Length; i++)
            {
                if (i > 0) await Task.Delay(40, token);
                token.ThrowIfCancellationRequested();
                if (SessionState.Locked || !ShortcutsEnabled || !Allowed(app)) return "not_allowed";
                if (InputSession.Replay(window, strokes[i])) continue;
                ShortcutFailed?.Invoke("Windows couldn’t send the shortcut. Release any held keys and check which app is active.");
                return "failed";
            }
            return "performed";
        }
        finally { shortcutReplay.Release(); }
    }

    private async Task<string> ActivateApplication(StartApp app, CancellationToken token)
    {
        if (IsActive(app)) return "activated";

        var window = FindApplicationWindow(app);
        token.ThrowIfCancellationRequested();
        if (SessionState.Locked) return "not_allowed";
        if (window != 0)
        {
            RequestWindowFocus(window, token);
        }
        else
        {
            var launched = app.Id == ExplorerId
                ? Start(ExplorerExe)
                : OpenShell("shell:AppsFolder\\" + app.Target);
            if (!launched) return "failed";
        }

        // The panel opens the app's shortcut page only after this result.
        // Wait for Windows to put the approved app in the foreground.
        var start = Stopwatch.GetTimestamp();
        do
        {
            token.ThrowIfCancellationRequested();
            if (SessionState.Locked || !Allowed(app)) return "not_allowed";
            if (IsActive(app)) return "activated";
            await Task.Delay(50, token);
        } while (Stopwatch.GetElapsedTime(start) < TimeSpan.FromSeconds(3));
        ShortcutFailed?.Invoke("Windows kept another app in front. Switch to the requested app and try again.");
        if (window == 0) return "opened";
        if (Identify(window)?.Id == app.Id) FlashTaskbar(window);
        return "failed";
    }

    private void RequestWindowFocus(nint window, CancellationToken token)
    {
        if (token.IsCancellationRequested || SessionState.Locked) return;
        if (IsIconic(window)) _ = ShowWindowAsync(window, ShowRestored);
        if (SetForegroundWindow(window) || windowFocusRequest is { IsCompleted: false }) return;

        // Try the target window's UI Automation provider when Windows denies
        // the ordinary activation request. Keep provider calls off the UI thread.
        _ = InputSession.GetWindowThreadProcessId(window, out var processId);
        if (processId == 0) return;
        var requestedAt = Stopwatch.GetTimestamp();
        windowFocusRequest = Task.Run(() =>
        {
            try
            {
                var target = AutomationElement.FromHandle(window);
                if (target.Current.ProcessId != processId || token.IsCancellationRequested ||
                    Stopwatch.GetElapsedTime(requestedAt) >= TimeSpan.FromSeconds(1) ||
                    !InputSession.IsDefaultInputDesktop()) return;
                target.SetFocus();
            }
            catch (Exception e) when (e is ElementNotAvailableException or ElementNotEnabledException ||
                                      IsShellFailure(e)) { }
        });
    }

    private static void FlashTaskbar(nint window)
    {
        var info = new FlashInfo
        {
            Size = (uint)Marshal.SizeOf<FlashInfo>(),
            Window = window,
            Flags = 2, // FLASHW_TRAY
            Count = 3
        };
        _ = FlashWindowEx(ref info);
    }

    private bool IsActive(StartApp app)
    {
        var window = InputSession.GetForegroundWindow();
        return (app.Id != ExplorerId || IsExplorerWindow(window)) && Identify(window)?.Id == app.Id;
    }

    private nint FindApplicationWindow(StartApp app)
    {
        nint match = 0;
        EnumWindows((window, context) =>
        {
            if (!IsWindowVisible(window) || GetWindow(window, 4) != 0 ||
                (app.Id == ExplorerId && !IsExplorerWindow(window)) || Identify(window)?.Id != app.Id) return true;
            match = window;
            return false;
        }, 0);
        return match;
    }

    public string[] Focused(IReadOnlyDictionary<string, Uri> targets)
    {
        var window = InputSession.GetForegroundWindow();
        var identity = ReadWindow(window);
        var app = Identify(identity);
        var ids = new List<string>();
        if (app?.Id == ExplorerId && IsExplorerWindow(window))
        {
            var path = WithExplorerWindow<string?>(window, ExplorerFolderPath, null);
            if (path != null)
            {
                var folder = settings.Folders.Find(f => string.Equals(Path.TrimEndingDirectorySeparator(f.Path),
                    Path.TrimEndingDirectorySeparator(path), StringComparison.OrdinalIgnoreCase));
                if (folder != null) ids.Add(folder.Id);
            }
        }

        if (app != null && Allowed(app) && (app.Id != ExplorerId || IsExplorerWindow(window)) &&
            (app.IRacingInstall is not { } install || WindowsPresets.IsIRacingSimulator(install, identity.Executable)))
            ids.Add(app.Id);
        if (identity.Executable is { } executable && Browsers.Contains(Path.GetFileName(executable), StringComparer.OrdinalIgnoreCase) &&
            targets.Count != 0)
        {
            if (cachedBrowserWindow != window)
            {
                cachedBrowserWindow = window;
                cachedAddressBar = null;
            }
            if (browserRead?.IsCompleted == true)
            {
                var result = browserRead.GetAwaiter().GetResult();
                if (result.Window == window) cachedAddressBar = result.Address;
                browserRead = null;
            }
            if (browserRead is null && Stopwatch.GetElapsedTime(browserReadAt) >= TimeSpan.FromSeconds(1))
            {
                browserReadAt = Stopwatch.GetTimestamp();
                browserRead = ReadBrowserAddress(window);
            }
            if (cachedAddressBar is { } address)
            {
                foreach (var (id, target) in targets)
                    if (SameWebAddress(address, target)) ids.Add(id);
            }
        }
        else { cachedBrowserWindow = 0; cachedAddressBar = null; }
        return ids.Distinct().Take(64).ToArray();
    }

    private static bool SameWebAddress(string address, Uri target)
    {
        // Chromium hides the scheme on many pages.
        if (!address.Contains("://", StringComparison.Ordinal)) address = target.Scheme + "://" + address;
        return SafeActions.WebUrl(address, false) is { } url &&
            url.Scheme == target.Scheme && url.IdnHost == target.IdnHost && url.Port == target.Port &&
            url.PathAndQuery == target.PathAndQuery && url.Fragment == target.Fragment;
    }

    private static Task<(nint Window, string? Address)> ReadBrowserAddress(nint window) =>
        Task.Run(() => (window, ReadBrowserAddressBar(window)));

    internal static string? ReadBrowserAddressBar(nint window)
    {
        if (window == 0 || InputSession.GetForegroundWindow() != window) return null;
        try
        {
            var element = AutomationElement.FromHandle(window);
            var knownAddressBar = new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                new OrCondition(new PropertyCondition(AutomationElement.AutomationIdProperty, "addressEditBox"),
                    new PropertyCondition(AutomationElement.AutomationIdProperty, "urlbar-input"),
                    new PropertyCondition(AutomationElement.NameProperty, "Address and search bar"),
                    new PropertyCondition(AutomationElement.NameProperty, "Search or enter web address")));
            var edit = element.FindFirst(TreeScope.Descendants, knownAddressBar);
            if (edit?.TryGetCurrentPattern(ValuePattern.Pattern, out var value) == true &&
                !edit.Current.HasKeyboardFocus && InputSession.GetForegroundWindow() == window)
                return ((ValuePattern)value).Current.Value;
        }
        // A browser can close or replace its address bar during a UI Automation read.
        catch (Exception e) when (e is ElementNotAvailableException or InvalidOperationException or COMException or ArgumentException) { }
        return null;
    }

    public byte[]? AppIcon(string appId, int side)
    {
        var app = apps.FirstOrDefault(a => a.Id == appId && Allowed(a));
        if (app is null) return null;
        var iid = typeof(IShellItemImageFactory).GUID;
        IShellItemImageFactory? factory = null;
        nint bitmap = 0;
        try
        {
            var path = app.Id == ExplorerId ? ExplorerExe : "shell:AppsFolder\\" + app.Target;
            if (SHCreateItemFromParsingName(path, 0, in iid, out factory) < 0 || factory.GetImage(new SizeNative(side, side), 4, out bitmap) < 0)
                return null;
            var source = Imaging.CreateBitmapSourceFromHBitmap(bitmap, 0, Int32Rect.Empty, BitmapSizeOptions.FromWidthAndHeight(side, side));
            return EncodeAppIcon(source, side);
        }
        catch (Exception e) when (IsShellFailure(e)) { return null; }
        finally { if (bitmap != 0) _ = DeleteObject(bitmap); Com.Release(factory); }
    }

    internal static byte[] EncodeAppIcon(BitmapSource source, int side)
    {
        var converted = new FormatConvertedBitmap(source, PixelFormats.Bgra32, null, 0);
        var pixels = new byte[side * side * 4];
        converted.CopyPixels(pixels, side * 4, 0);
        EnlargeSmallAppIcon(converted, pixels, side);

        var result = new byte[side * side * 3];
        for (int i = 0; i < side * side; i++)
        {
            var alpha = pixels[4 * i + 3];
            var color = alpha == 0 ? 0x2945 : (pixels[4 * i + 2] >> 3) << 11 | (pixels[4 * i + 1] >> 2) << 5 | pixels[4 * i] >> 3;
            result[2 * i] = (byte)color;
            result[2 * i + 1] = (byte)(color >> 8);
            result[side * side * 2 + i] = alpha;
        }
        return result;
    }

    private static void EnlargeSmallAppIcon(BitmapSource source, byte[] pixels, int side)
    {
        int left = side, top = side, right = -1, bottom = -1;
        for (int y = 0; y < side; y++)
        {
            for (int x = 0; x < side; x++)
            {
                if (pixels[(y * side + x) * 4 + 3] == 0) continue;
                left = Math.Min(left, x);
                right = Math.Max(right, x);
                top = Math.Min(top, y);
                bottom = y;
            }
        }
        if (right < left) return;

        int width = right - left + 1, height = bottom - top + 1;
        int longest = Math.Max(width, height);
        // Windows can return a full-size canvas with a small fallback icon
        // in its centre. Leave the margins of normal-size artwork intact.
        if (longest > side / 2) return;

        var cropped = new CroppedBitmap(source, new Int32Rect(left, top, width, height));
        var premultiplied = new FormatConvertedBitmap(cropped, PixelFormats.Pbgra32, null, 0);
        double scale = (double)side / longest;
        var scaled = new TransformedBitmap(premultiplied, new ScaleTransform(scale, scale));
        var straightAlpha = new FormatConvertedBitmap(scaled, PixelFormats.Bgra32, null, 0);
        int stride = scaled.PixelWidth * 4;
        var enlarged = new byte[stride * scaled.PixelHeight];
        straightAlpha.CopyPixels(enlarged, stride, 0);
        int xOffset = (side - scaled.PixelWidth) / 2;
        int yOffset = (side - scaled.PixelHeight) / 2;
        Array.Clear(pixels);
        for (int y = 0; y < scaled.PixelHeight; y++)
            Array.Copy(enlarged, y * stride, pixels, ((y + yOffset) * side + xOffset) * 4, stride);
    }

    public Task<bool> SetObsValue(string id, int value, object owner, CancellationToken token) =>
        obs?.SetAudioValue(id, value, owner, () => SessionState.Locked, token) ?? Task.FromResult(false);

    public void AbandonObsHolds(object owner) => obs?.AbandonDisplay(owner);

    public bool SetValue(string id, int value) => !SessionState.Locked &&
        (id.StartsWith("media.", StringComparison.Ordinal) ? Audio.Set(id, value) : Audio.SetTarget(id, value, IdentifyAudioApp));

    public bool SetCoughValue(int value, object session) =>
        cough.Set(value, session, () => SessionState is { Locked: false, DisplayAwake: not false });

    public IEnumerable<AudioValue> Values()
    {
        var (inputs, levels) = Audio.ReadTargets(IdentifyAudioApp);
        if (!inputs.SequenceEqual(audioInputs))
        {
            audioInputs = inputs;
            Changed();
        }
        return Audio.Read().Concat(levels.Select(pair => new AudioValue(pair.Key, pair.Value)))
            .Concat(obs?.AudioValues() ?? []).ToArray();
    }

    private string? IdentifyAudioApp(uint pid) => Identify(ReadProcess(pid)) is { } app && Allowed(app) ? app.Id : null;
    public Dictionary<string, object?> Metrics(uint generation)
    {
        // Keep the sampling interval independent of how many displays publish it.
        if (latestMetrics == null || Stopwatch.GetElapsedTime(lastMetricsAt) >= TimeSpan.FromSeconds(1))
        {
            latestMetrics = metrics.Read(generation);
            lastMetricsAt = Stopwatch.GetTimestamp();
        }
        return new(latestMetrics) { ["generation"] = generation };
    }

    private static StartApp[] ScanApps()
    {
        object? shell = null, folder = null, items = null;
        var list = new List<StartApp> { Explorer };
        try
        {
            shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!);
            folder = ((dynamic)shell!).NameSpace("shell:AppsFolder");
            if (folder is null) return [Explorer];
            items = ((dynamic)folder).Items();
            var count = Math.Min((int)((dynamic)items!).Count, 4000);
            for (var i = 0; i < count; i++)
            {
                object? item = null;
                try
                {
                    item = ((dynamic)items!).Item(i);
                    if (item is null) continue;
                    dynamic row = item;
                    string name = row.Name, target = row.Path;
                    if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(target) || target.Length > 1024 ||
                        target.Any(char.IsControl)) continue;
                    var exe = row.ExtendedProperty("System.Link.TargetParsingPath") as string;
                    if (exe == null && target.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && Path.IsPathFullyQualified(target))
                        exe = target;
                    if (string.Equals(exe, ExplorerExe, StringComparison.OrdinalIgnoreCase) ||
                        target.Equals("Microsoft.Windows.Explorer", StringComparison.OrdinalIgnoreCase)) continue;
                    list.Add(new("windows." + Hash(target.ToUpperInvariant())[..32], name, target, exe,
                        WindowsPresets.IRacingInstallDirectory(exe)));
                }
                catch (Exception e) when (IsShellFailure(e)) { }
                finally { Com.Release(item); }
            }
        }
        catch (Exception e) when (IsShellFailure(e)) { }
        finally { Com.Release(items); Com.Release(folder); Com.Release(shell); }
        return list.DistinctBy(a => a.Id).OrderBy(a => a.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
    }

    private StartApp? Identify(nint window) => Identify(ReadWindow(window));

    private StartApp? Identify((string? Aumid, string? Executable) identity) =>
        apps.Where(a => Matches(a, identity)).OrderByDescending(a =>
            !string.IsNullOrEmpty(identity.Aumid) && a.Target.Equals(identity.Aumid, StringComparison.OrdinalIgnoreCase))
            .ThenByDescending(Allowed).FirstOrDefault();

    private static bool Matches(StartApp app, (string? Aumid, string? Executable) identity) =>
        (!string.IsNullOrEmpty(identity.Aumid) && app.Target.Equals(identity.Aumid, StringComparison.OrdinalIgnoreCase)) ||
        (app.Executable is not null && identity.Executable is not null && app.Executable.Equals(identity.Executable, StringComparison.OrdinalIgnoreCase)) ||
        (app.IRacingInstall is { } install && WindowsPresets.IsIRacingSimulator(install, identity.Executable));

    private static (string? Aumid, string? Executable) ReadWindow(nint window)
    {
        _ = InputSession.GetWindowThreadProcessId(window, out var pid);
        if (pid == 0 || pid == Environment.ProcessId) return default;
        var (aumid, executable) = ReadProcess(pid);
        return (aumid ?? WindowAppId(window), executable);
    }

    private static (string? Aumid, string? Executable) ReadProcess(uint pid)
    {
        if (pid == 0 || pid == Environment.ProcessId) return default;
        var process = OpenProcess(0x1000, false, pid);
        if (process == 0) return default;
        try
        {
            uint length = 32768;
            var image = new StringBuilder((int)length);
            var exe = QueryFullProcessImageNameW(process, 0, image, ref length) ? image.ToString() : null;
            length = 512;
            var name = new StringBuilder((int)length);
            return (GetApplicationUserModelId(process, ref length, name) == 0 ? name.ToString() : null, exe);
        }
        finally { _ = CloseHandle(process); }
    }

    private static string? WindowAppId(nint window)
    {
        var iid = typeof(IPropertyStore).GUID;
        IPropertyStore? store = null;
        try
        {
            if (SHGetPropertyStoreForWindow(window, in iid, out store) < 0) return null;
            var key = new PropertyKey(new("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), 5);
            return Com.ReadStringProperty(store, key);
        }
        finally { Com.Release(store); }
    }

    private static bool IsExplorerWindow(nint window)
    {
        var name = new StringBuilder(64);
        _ = GetClassNameW(window, name, name.Capacity);
        return name.ToString() is "CabinetWClass" or "ExploreWClass";
    }

    internal bool RaiseObsMultiview()
    {
        if (SessionState.Locked) return false;
        nint match = 0;
        EnumWindows((window, _) =>
        {
            if (!IsWindowVisible(window)) return true;
            var title = new StringBuilder(128);
            if (GetWindowTextW(window, title, title.Capacity) == 0 ||
                !title.ToString().StartsWith("Multiview", StringComparison.OrdinalIgnoreCase)) return true;
            var identity = ReadWindow(window);
            var executable = Path.GetFileName(identity.Executable);
            if (!string.Equals(executable, "obs64.exe", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(executable, "obs.exe", StringComparison.OrdinalIgnoreCase)) return true;
            match = window;
            return false;
        }, 0);
        if (match == 0) return false;
        RequestWindowFocus(match, CancellationToken.None);
        return true;
    }

    private static nint FindExplorerWindow()
    {
        var foreground = InputSession.GetForegroundWindow();
        if (IsExplorerWindow(foreground)) return foreground;

        // Choose the first visible Explorer window in desktop Z order, even
        // when a different app is in front.
        var window = GetTopWindow(0);
        for (var i = 0; window != 0 && i < 1024; i++, window = GetWindow(window, 2))
            if (IsWindowVisible(window) && IsExplorerWindow(window)) return window;
        return 0;
    }

    private static T WithExplorerWindow<T>(nint window, Func<dynamic, T> operation, T fallback)
    {
        if (!IsExplorerWindow(window)) return fallback;
        object? shell = null, windows = null;
        try
        {
            shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!);
            windows = ((dynamic)shell!).Windows();
            int count = ((dynamic)windows!).Count;
            for (var i = 0; i < Math.Min(count, 128); i++)
            {
                object? item = null;
                try
                {
                    item = ((dynamic)windows!).Item(i);
                    if (item is not null && Convert.ToInt64(((dynamic)item).HWND) == (long)window)
                        return operation(item!);
                }
                finally { Com.Release(item); }
            }
        }
        catch (Exception e) when (IsShellFailure(e)) { }
        finally { Com.Release(windows); Com.Release(shell); }
        return fallback;
    }

    internal static string? ExplorerFolderPath(object window)
    {
        object? view = null, folder = null, item = null;
        try
        {
            view = ((dynamic)window).Document;
            folder = ((dynamic)view!).Folder;
            item = ((dynamic)folder!).Self;
            // Explorer's file URL can use legacy character encoding. The
            // Shell folder item provides the Unicode filesystem path directly.
            var path = ((dynamic)item!).Path as string;
            if (!string.IsNullOrEmpty(path) && Path.IsPathFullyQualified(path)) return path;
        }
        catch (Exception e) when (IsShellFailure(e)) { }
        finally { Com.Release(item); Com.Release(folder); Com.Release(view); }

        var url = ((dynamic)window).LocationURL as string;
        return Uri.TryCreate(url, UriKind.Absolute, out var file) && file.IsFile ? file.LocalPath : null;
    }

    private static bool OpenWebsite(Uri url, bool newWindow)
    {
        if (!newWindow) return OpenShell(url.AbsoluteUri);
        var executable = new StringBuilder(32768);
        uint length = (uint)executable.Capacity;
        if (AssocQueryStringW(0x1000, 2, url.Scheme, null, executable, ref length) != 0) return false;
        var exe = executable.ToString();
        if (!Path.IsPathFullyQualified(exe) || !Browsers.Contains(Path.GetFileName(exe), StringComparer.OrdinalIgnoreCase)) return false;
        return Start(exe, Path.GetFileName(exe).Equals("firefox.exe", StringComparison.OrdinalIgnoreCase) ? "-new-window" : "--new-window",
            url.AbsoluteUri);
    }

    internal static bool OpenShell(string file)
    {
        // The shell can forward to an existing window without returning a process.
        using var process = Process.Start(new ProcessStartInfo(file) { UseShellExecute = true });
        return true;
    }
    private static bool Start(string file, params string[] args)
    {
        var launch = new ProcessStartInfo(file);
        foreach (var arg in args) launch.ArgumentList.Add(arg);
        return Process.Start(launch) is { } process && DisposeProcess(process);
    }
    private static bool DisposeProcess(Process process) { process.Dispose(); return true; }

    internal static bool IsShellFailure(Exception e) => e is COMException or RuntimeBinderException or InvalidOperationException or
        Win32Exception or IOException or UnauthorizedAccessException or ArgumentException;

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct SizeNative(int Width, int Height);
    [StructLayout(LayoutKind.Sequential)]
    private struct FlashInfo
    {
        public uint Size;
        public nint Window;
        public uint Flags, Count, Timeout;
    }
    [ComImport, Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItemImageFactory
    {
        [PreserveSig] int GetImage(SizeNative size, int flags, out nint bitmap);
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] private static extern int SHCreateItemFromParsingName(string path, nint context, in Guid iid, out IShellItemImageFactory item);
    [DllImport("shell32.dll")] private static extern int SHGetPropertyStoreForWindow(nint window, in Guid iid, out IPropertyStore store);
    [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool DeleteObject(nint bitmap);
    [DllImport("kernel32.dll")] private static extern nint OpenProcess(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, uint pid);
    [DllImport("kernel32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool CloseHandle(nint handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern int GetApplicationUserModelId(nint process, ref uint size, StringBuilder id);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool QueryFullProcessImageNameW(nint process, uint flags, StringBuilder image, ref uint size);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool LockWorkStation();
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool SetForegroundWindow(nint window);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool FlashWindowEx(ref FlashInfo info);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool ShowWindowAsync(nint window, int command);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsZoomed(nint window);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern nint GetWindow(nint window, uint command);
    [DllImport("user32.dll")] private static extern nint GetTopWindow(nint window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(nint window, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(nint window, StringBuilder title, int max);
    private delegate bool WindowCallback(nint window, nint context);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool EnumWindows(WindowCallback callback, nint context);
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] private static extern int AssocQueryStringW(uint flags, uint type, string association, string? extra, StringBuilder value, ref uint length);
}

internal static class Sta
{
    public static Task<T> Run<T>(Func<T> work)
    {
        var completion = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { completion.SetResult(work()); }
            catch (Exception e) { completion.SetException(e); }
        }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return completion.Task;
    }
}
