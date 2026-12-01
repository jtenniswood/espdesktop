using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using static EspDesktop.Core.Protocol;

namespace EspDesktop.Core;

internal sealed record AllowanceReading(
    [property: JsonPropertyName("service")] string Service,
    [property: JsonPropertyName("remainingPercent")] int RemainingPercent,
    [property: JsonPropertyName("resetsAt")] uint ResetsAt,
    [property: JsonPropertyName("observedAt")] uint ObservedAt);

internal static class TokenUsage
{
    internal static IReadOnlyList<string> Providers { get; } = ["codex", "claude", "opencode-go", "cursor", "antigravity"];
    private static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        Timeout = TimeSpan.FromSeconds(12),
        MaxResponseContentBufferSize = 1024 * 1024,
    };

    // Null means a temporary failure. An empty result clears a previously published reading.
    public static async Task<AllowanceReading[]?> Read(string provider, CancellationToken token)
    {
        try
        {
            return provider switch
            {
                "codex" => One(await ReadCodex(token)),
                "claude" => await ReadClaude(token),
                "opencode-go" => await ReadOpenCode(token),
                "cursor" => await ReadCursor(token),
                "antigravity" => One(await ReadAntigravity(token)),
                _ => [],
            };
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return null; }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception or
                                      HttpRequestException or JsonException or InvalidOperationException or FormatException)
        {
            return null;
        }
    }

    private static AllowanceReading[]? One(AllowanceReading? reading) => reading is null ? null : [reading];

    private static string UserProfile => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    private static string? FindExecutable(string name, params string[] installDirectories)
    {
        var directories = installDirectories.Append(Path.Combine(UserProfile, ".local", "bin"))
            .Concat((Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator));
        foreach (var entry in directories)
        {
            var directory = entry.Trim('"');
            if (!Path.IsPathFullyQualified(directory)) continue;
            var candidate = Path.Combine(directory, name + ".exe");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }

    private static async Task<T?> Run<T>(string? executable, string[] arguments, string directory, int seconds,
        Func<Process, CancellationToken, Task<T?>> read, CancellationToken token) where T : class
    {
        if (executable is null) return null;
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(seconds));
        var start = new ProcessStartInfo(executable)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = directory,
        };
        start.Environment["LC_ALL"] = "en_US.UTF-8";
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        using var process = Process.Start(start);
        if (process is null) return null;
        var stderr = process.StandardError.BaseStream.CopyToAsync(Stream.Null, deadline.Token);
        try { return await read(process, deadline.Token); }
        finally
        {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) { }
            await deadline.CancelAsync();
            try { await stderr; }
            catch (Exception error) when (error is IOException or OperationCanceledException) { }
        }
    }

    private static Task<string?> Command(string? executable, string[] args, string directory, int timeout,
        CancellationToken token) => Run<string>(executable, args, directory, timeout, async (process, cancel) =>
    {
        process.StandardInput.Close();
        using var output = new MemoryStream();
        var buffer = new byte[4096];
        int length;
        while ((length = await process.StandardOutput.BaseStream.ReadAsync(buffer, cancel)) > 0)
        {
            if (output.Length + length > 1024 * 1024) return null;
            output.Write(buffer, 0, length);
        }
        await process.WaitForExitAsync(cancel);
        return process.ExitCode == 0 ? System.Text.Encoding.UTF8.GetString(output.ToArray()) : null;
    }, token);

    private static string? FindCodex()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var openAi = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "npm", "node_modules", "@openai");
        var npm = Path.Combine(openAi, "codex");
        var architecture = RuntimeInformation.ProcessArchitecture == Architecture.Arm64 ? "arm64" : "x64";
        var target = architecture == "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
        var package = $"codex-win32-{architecture}";
        return FindExecutable("codex",
            Path.Combine(local, "OpenAI", "Codex", "bin"),
            Path.Combine(openAi, package, "vendor", target, "bin"),
            Path.Combine(npm, "node_modules", "@openai", package, "vendor", target, "bin"),
            Path.Combine(npm, "vendor", target, "bin"));
    }

    private static Task<AllowanceReading?> ReadCodex(CancellationToken token) =>
        Run<AllowanceReading>(FindCodex(), ["-s", "read-only", "-a", "never", "app-server", "--listen", "stdio://"],
            UserProfile, 15, async (process, cancel) =>
            {
                async Task Send(string line)
                {
                    await process.StandardInput.WriteLineAsync(line.AsMemory(), cancel);
                    await process.StandardInput.FlushAsync(cancel);
                }
                await Send("""{"id":1,"method":"initialize","params":{"clientInfo":{"name":"espdesktop","version":"1"}}}""");
                var initialized = false;
                for (var count = 0; count < 128; count++)
                {
                    var line = await process.StandardOutput.ReadLineAsync(cancel);
                    if (line is null || line.Length > 1024 * 1024) return null;
                    using var reply = JsonDocument.Parse(line);
                    var id = Number(reply.RootElement, "id");
                    if (id == 1 && !initialized)
                    {
                        if (Property(reply.RootElement, "result").ValueKind != JsonValueKind.Object) return null;
                        initialized = true;
                        await Send("""{"method":"initialized"}""");
                        await Send("""{"id":2,"method":"account/rateLimits/read"}""");
                    }
                    if (id == 2 && initialized) return ParseCodex(reply.RootElement, DateTimeOffset.UtcNow);
                }
                return null;
            }, token);

    internal static AllowanceReading? ParseCodex(JsonElement reply, DateTimeOffset now)
    {
        if (Number(reply, "id") != 2) return null;
        var result = Property(reply, "result");
        var limits = Property(Property(result, "rateLimitsByLimitId"), "codex");
        if (limits.ValueKind != JsonValueKind.Object) limits = Property(result, "rateLimits");
        if (TextIfPresent(limits, "limitId") is not ("" or "codex")) return null;
        foreach (var name in new[] { "primary", "secondary" })
        {
            var window = Property(limits, name);
            if (Number(window, "windowDurationMins") == 7 * 24 * 60 &&
                Number(window, "usedPercent") is >= 0 and <= 100 and var percent &&
                Property(window, "resetsAt") is { ValueKind: JsonValueKind.Number } reset && reset.TryGetUInt32(out var seconds))
                return Reading("codex", 100 - percent, seconds, now);
        }
        return null;
    }

    private static async Task<AllowanceReading[]?> ReadClaude(CancellationToken token)
    {
        var executable = FindExecutable("claude");
        var auth = await Command(executable, ["auth", "status"], UserProfile, 5, token);
        if (auth is null) return null;
        using var document = JsonDocument.Parse(auth);
        var data = document.RootElement;
        if (Property(data, "loggedIn").ValueKind == JsonValueKind.False) return [];
        var method = TextIfPresent(data, "authMethod");
        if (method is "api_key" or "api_key_helper" or "third_party") return [];
        if (Property(data, "loggedIn").ValueKind != JsonValueKind.True || method is not ("claude.ai" or "oauth_token")) return null;
        var output = await Command(executable, ["--safe-mode", "--strict-mcp-config", "--tools", "",
            "--no-session-persistence", "--output-format", "json", "-p", "/usage"], UserProfile, 15, token);
        if (output is null) return null;
        using var usage = JsonDocument.Parse(output);
        return One(ParseClaude(usage.RootElement, DateTimeOffset.UtcNow));
    }

    internal static AllowanceReading? ParseClaude(JsonElement reply, DateTimeOffset now)
    {
        if (Property(reply, "is_error").ValueKind != JsonValueKind.False ||
            Number(reply, "num_turns") != 0 || TextIfPresent(reply, "local_command") != "usage") return null;
        var match = Regex.Match(TextIfPresent(reply, "result"),
            @"^\s*Current week \(all models\):\s+(\d{1,3})% used\s*[·,]\s*resets\s+([A-Za-z]{3} \d{1,2})(?: at |, )(\d{1,2}(?::\d{2})?\s*[ap]m)\s*\(([^)\r\n]+)\)\s*$",
            RegexOptions.IgnoreCase | RegexOptions.Multiline | RegexOptions.CultureInvariant);
        if (!match.Success || !int.TryParse(match.Groups[1].Value, out var used) || used > 100) return null;
        TimeZoneInfo zone;
        try { zone = TimeZoneInfo.FindSystemTimeZoneById(match.Groups[4].Value); }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException) { return null; }
        var year = TimeZoneInfo.ConvertTime(now, zone).Year;
        var time = match.Groups[3].Value.Replace(" ", "", StringComparison.Ordinal);
        foreach (var resetYear in new[] { year, year + 1 })
        {
            if (!DateTime.TryParseExact($"{resetYear} {match.Groups[2].Value} {time}",
                    ["yyyy MMM d htt", "yyyy MMM d h:mmtt"], CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out var local) || zone.IsInvalidTime(local)) continue;
            var reset = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(local, zone));
            if (reset > now && reset - now <= TimeSpan.FromDays(8))
                return Reading("claude", 100 - used, reset.ToUnixTimeSeconds(), now);
        }
        return null;
    }

    private static async Task<AllowanceReading?> ReadAntigravity(CancellationToken token)
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var executable = FindExecutable("agy", Path.Combine(local, "agy", "bin"));
        var output = await Command(executable, ["-p", "/usage", "--output-format", "json"], Path.GetTempPath(), 20, token);
        if (output is null) return null;
        using var document = JsonDocument.Parse(output);
        return ParseAntigravity(document.RootElement, DateTimeOffset.UtcNow);
    }

    internal static AllowanceReading? ParseAntigravity(JsonElement reply, DateTimeOffset now)
    {
        var command = Property(reply, "command");
        if (TextIfPresent(reply, "status") != "SUCCESS" || Number(reply, "num_turns") != 0 ||
            TextIfPresent(command, "name") != "usage") return null;
        var matches = Items(Property(Property(command, "data"), "groups"))
            .SelectMany(group => Items(Property(group, "buckets")))
            .Where(bucket => TextIfPresent(bucket, "id") == "gemini-weekly").Take(2).ToArray();
        if (matches.Length != 1 || TextIfPresent(matches[0], "window") != "weekly" ||
            Property(matches[0], "disabled").ValueKind == JsonValueKind.True ||
            Number(matches[0], "remaining_fraction") is not (>= 0 and <= 1 and var fraction)) return null;
        var reset = Reset(TextIfPresent(matches[0], "reset_time"), now, 8);
        return Reading("antigravity", fraction * 100, reset ?? 0, now);
    }

    private static async Task<AllowanceReading[]?> ReadOpenCode(CancellationToken token)
    {
        var xdg = Environment.GetEnvironmentVariable("XDG_DATA_HOME");
        var directory = Path.Combine(Path.IsPathFullyQualified(xdg ?? "") ? xdg! : Path.Combine(UserProfile, ".local", "share"), "opencode");
        var overridePath = Environment.GetEnvironmentVariable("OPENCODE_DB");
        var database = Path.IsPathFullyQualified(overridePath ?? "") ? overridePath! : Path.Combine(directory, "opencode.db");
        var login = OpenCodeLogin.Read(database);
        if (login is null)
        {
            var auth = Path.Combine(directory, "auth.json");
            if (!File.Exists(auth)) return [];
            using var file = JsonDocument.Parse(await File.ReadAllTextAsync(auth, token));
            var go = Property(file.RootElement, "opencode-go");
            var key = TextIfPresent(go, "key");
            if (TextIfPresent(go, "type") != "api" || !HeaderValue(key)) return [];
            login = new OpenCodeLogin(key, "");
        }
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://opencode.ai/zen/go/v1/usage");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);
        if (HeaderValue(login.Workspace)) request.Headers.Add("x-opencode-org-id", login.Workspace);
        request.Headers.Accept.ParseAdd("application/json");
        using var response = await Http.SendAsync(request, token);
        if (response.StatusCode == HttpStatusCode.Unauthorized) return [];
        if (response.StatusCode is not (HttpStatusCode.OK or HttpStatusCode.Forbidden)) return null;
        using var data = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
        if (response.StatusCode == HttpStatusCode.Forbidden)
            return TextIfPresent(Property(data.RootElement, "error"), "message") == "OpenCode Go subscription required." ? [] : null;
        var readings = ParseOpenCode(data.RootElement, DateTimeOffset.UtcNow);
        return readings.Length > 0 ? readings : null;
    }

    internal static AllowanceReading[] ParseOpenCode(JsonElement response, DateTimeOffset now)
    {
        var usage = Property(response, "usage");
        var readings = new List<AllowanceReading>();
        foreach (var (period, service) in new[] { ("weekly", "opencode-go"), ("monthly", "opencode-go-monthly") })
        {
            var window = Property(usage, period);
            if (Number(window, "percent") is >= 0 and <= 100 and var percent &&
                Reset(TextIfPresent(window, "resetsAt"), now) is long reset &&
                Reading(service, 100 - percent, reset, now) is { } reading) readings.Add(reading);
        }
        return [.. readings];
    }

    private static async Task<AllowanceReading[]?> ReadCursor(CancellationToken token)
    {
        var auth = Path.Combine(UserProfile, ".cursor", "auth.json");
        if (!File.Exists(auth)) return [];
        using var document = JsonDocument.Parse(await File.ReadAllTextAsync(auth, token));
        var cookie = CursorCookie(TextIfPresent(document.RootElement, "accessToken"), DateTimeOffset.UtcNow);
        if (cookie is null) return [];
        var monthly = CursorRequest(HttpMethod.Get, "api/usage-summary", cookie, token);
        var weekly = CursorRequest(HttpMethod.Post, "api/dashboard/get-sand-usage-status", cookie, token);
        return One(ParseCursor(await monthly, await weekly, DateTimeOffset.UtcNow));
    }

    internal static string? CursorCookie(string token, DateTimeOffset now)
    {
        var parts = token.Split('.');
        if (parts.Length != 3 || !parts.All(IsBase64Url)) return null;
        var payload = parts[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight((payload.Length + 3) / 4 * 4, '=');
        using var document = JsonDocument.Parse(Convert.FromBase64String(payload));
        var identity = document.RootElement;
        var user = TextIfPresent(identity, "sub").Split('|', StringSplitOptions.RemoveEmptyEntries).LastOrDefault();
        return user is not null && IsBase64Url(user) && Number(identity, "exp") > now.ToUnixTimeSeconds() + 60
            ? $"WorkosCursorSessionToken={user}%3A%3A{token}" : null;
    }

    private static bool IsBase64Url(string value) =>
        value.Length > 0 && value.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_');

    private static async Task<JsonElement> CursorRequest(HttpMethod method, string route, string cookie, CancellationToken token)
    {
        try
        {
            using var request = new HttpRequestMessage(method, "https://cursor.com/" + route);
            request.Headers.Add("Cookie", cookie);
            request.Headers.Accept.ParseAdd("application/json");
            if (method == HttpMethod.Post)
            {
                request.Headers.Add("Origin", "https://cursor.com");
                request.Content = new StringContent("{}", System.Text.Encoding.UTF8, "application/json");
            }
            using var response = await Http.SendAsync(request, token);
            if (!response.IsSuccessStatusCode) return default;
            using var document = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
            return document.RootElement.Clone();
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return default; }
        catch (Exception error) when (error is HttpRequestException or JsonException) { return default; }
    }

    internal static AllowanceReading? ParseCursor(JsonElement monthly, JsonElement weekly, DateTimeOffset now)
    {
        if (Property(weekly, "isUnified").ValueKind == JsonValueKind.True)
        {
            if (Property(weekly, "includedLimitZero").ValueKind == JsonValueKind.True) return null;
            return CursorReading(Number(weekly, "usagePercent"), TextIfPresent(weekly, "nextResetTimestampUtc"), now, 8);
        }
        if (Property(monthly, "isUnlimited").ValueKind == JsonValueKind.True ||
            TextIfPresent(monthly, "membershipType").ToLowerInvariant() is "team" or "enterprise") return null;
        var plan = Property(Property(monthly, "individualUsage"), "plan");
        if (Property(plan, "enabled").ValueKind == JsonValueKind.False) return null;
        var percent = Number(plan, "totalPercentUsed");
        if (percent is null && Number(plan, "limit") is > 0 and var limit && Number(plan, "used") is double used)
            percent = used / limit * 100;
        return CursorReading(percent, TextIfPresent(monthly, "billingCycleEnd"), now, 32);
    }

    private static AllowanceReading? CursorReading(double? used, string timestamp, DateTimeOffset now, int days) =>
        used is >= 0 and var percent && double.IsFinite(percent) && Reset(timestamp, now, days) is long reset
            ? Reading("cursor", 100 - Math.Min(percent, 100), reset, now) : null;

    private static long? Reset(string value, DateTimeOffset now, int days = int.MaxValue)
    {
        if (DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var reset) &&
            reset > now && (reset - now).TotalDays <= days) return reset.ToUnixTimeSeconds();
        return null;
    }

    private static AllowanceReading? Reading(string service, double percent, long reset, DateTimeOffset now)
    {
        var observed = now.ToUnixTimeSeconds();
        if (observed is < 1 or > uint.MaxValue || reset > uint.MaxValue || (reset != 0 && reset <= observed)) return null;
        return new AllowanceReading(service, (int)Math.Round(percent, MidpointRounding.AwayFromZero), (uint)reset, (uint)observed);
    }

    private static JsonElement Property(JsonElement value, string key) =>
        value.ValueKind == JsonValueKind.Object && value.TryGetProperty(key, out var item) ? item : default;
    private static string TextIfPresent(JsonElement value, string key) =>
        Property(value, key).ValueKind == JsonValueKind.String ? Text(value, key) : "";
    private static double? Number(JsonElement value, string key) =>
        Property(value, key) is { ValueKind: JsonValueKind.Number } number && number.TryGetDouble(out var result) ? result : null;
    private static IEnumerable<JsonElement> Items(JsonElement value) =>
        value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().ToArray() : [];
    private static bool HeaderValue(string value) => value.Length > 0 && value.All(character => character is >= '!' and <= '~');

    private sealed record OpenCodeLogin(string Token, string Workspace)
    {
        // Use the SQLite library shipped with Windows and open OpenCode's database read-only.
        internal static OpenCodeLogin? Read(string path)
        {
            if (!OperatingSystem.IsWindows() || !File.Exists(path)) return null;
            var status = Open(path, out var database, 1, 0);
            try
            {
                if (status != 0 || Prepare(database, """
                    SELECT value FROM credential
                    WHERE active = 1 AND integration_id IN ('opencode-go', 'opencode')
                    ORDER BY CASE integration_id WHEN 'opencode-go' THEN 0 ELSE 1 END, time_updated DESC
                    """, -1, out var statement, 0) != 0) return null;
                try
                {
                    while (Step(statement) == 100)
                    {
                        var value = Marshal.PtrToStringUTF8(ColumnText(statement, 0));
                        if (value is null) continue;
                        try
                        {
                            using var document = JsonDocument.Parse(value);
                            var login = document.RootElement;
                            var token = TextIfPresent(login, "type") switch
                            {
                                "key" => TextIfPresent(login, "key"),
                                "oauth" => TextIfPresent(login, "access"),
                                _ => "",
                            };
                            if (HeaderValue(token))
                                return new OpenCodeLogin(token, TextIfPresent(Property(login, "metadata"), "orgID"));
                        }
                        catch (JsonException) { }
                    }
                    return null;
                }
                finally { FinalizeStatement(statement); }
            }
            finally { Close(database); }
        }

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_open_v2", CallingConvention = CallingConvention.Cdecl)]
        private static extern int Open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, out nint database, int flags, nint vfs);

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_prepare_v2", CallingConvention = CallingConvention.Cdecl)]
        private static extern int Prepare(nint database, [MarshalAs(UnmanagedType.LPUTF8Str)] string sql, int length,
            out nint statement, nint tail);

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_step", CallingConvention = CallingConvention.Cdecl)]
        private static extern int Step(nint statement);

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_column_text", CallingConvention = CallingConvention.Cdecl)]
        private static extern nint ColumnText(nint statement, int column);

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_finalize", CallingConvention = CallingConvention.Cdecl)]
        private static extern int FinalizeStatement(nint statement);

        [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_close", CallingConvention = CallingConvention.Cdecl)]
        private static extern int Close(nint database);
    }
}
