using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Security;
using System.Text.Json;

namespace EspDesktop.Core;

internal enum PairingPromptKind
{
    Unavailable,
    Code,
    Reset
}

internal readonly record struct PairingPrompt(PairingPromptKind Kind, int? CodeLength = null)
{
    internal const int ShortLength = 4;
    internal const int LegacyLength = 8;
    internal static PairingPrompt Unavailable => new(PairingPromptKind.Unavailable);
}

internal static class DisplayPairingPrompt
{
    public static Task<PairingPrompt> Request(DisplayEndpoint endpoint, string? expectedFingerprint, CancellationToken token) =>
        endpoint.UsbPort is { } port ? RequestUsb(port, expectedFingerprint, UsbDisplayStream.Connect, token) :
        endpoint.Settings is { } settings ? Request(settings, token) : Task.FromResult(PairingPrompt.Unavailable);

    internal static Task<PairingPrompt> Request(Uri settings, CancellationToken token) =>
        Request(HttpMethod.Get, new Uri(settings, "/companion/pairing?show_on_display=1"), DisplayEndpoint.ConnectLocal, token);

    internal static Task<PairingPrompt> RequestUsb(string port, string? expectedFingerprint,
        Func<string, CancellationToken, ValueTask<Stream>> connect, CancellationToken token) =>
        Request(HttpMethod.Post, new Uri("https://localhost/companion/usb-pairing"), (_, cancellation) => connect(port, cancellation),
            token, new SslClientAuthenticationOptions
            {
                RemoteCertificateValidationCallback = (_, certificate, _, _) => certificate is not null &&
                    (expectedFingerprint is null || Protocol.Hash(certificate.GetRawCertData())
                        .Equals(expectedFingerprint, StringComparison.OrdinalIgnoreCase))
            });

    private static async Task<PairingPrompt> Request(HttpMethod method, Uri url,
        Func<SocketsHttpConnectionContext, CancellationToken, ValueTask<Stream>> connect, CancellationToken token,
        SslClientAuthenticationOptions? tls = null)
    {
        var handler = new SocketsHttpHandler
        {
            UseProxy = false,
            AllowAutoRedirect = false,
            UseCookies = false,
            ConnectCallback = connect
        };
        if (tls is not null) handler.SslOptions = tls;
        using var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(5), MaxResponseContentBufferSize = 8192 };
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Accept.ParseAdd("application/json");
        try
        {
            using var response = await client.SendAsync(request, token);
            if (response.StatusCode != HttpStatusCode.OK) return PairingPrompt.Unavailable;
            using var json = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
            var status = json.RootElement;
            if (status.ValueKind != JsonValueKind.Object ||
                !status.TryGetProperty("available", out var available) || available.ValueKind != JsonValueKind.True)
                return PairingPrompt.Unavailable;
            int? length = status.TryGetProperty("code_length", out var size) && size.ValueKind == JsonValueKind.Number &&
                size.TryGetInt32(out var reported) && reported is PairingPrompt.ShortLength or PairingPrompt.LegacyLength
                ? reported : null;
            if (status.TryGetProperty("paired", out var paired) && paired.ValueKind == JsonValueKind.True)
                return new(PairingPromptKind.Reset, length);
            return status.TryGetProperty("active", out var active) && active.ValueKind == JsonValueKind.True
                ? new(PairingPromptKind.Code, length) : new(PairingPromptKind.Unavailable, length);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or JsonException ||
                                  e is OperationCanceledException && !token.IsCancellationRequested)
        { return PairingPrompt.Unavailable; }
    }
}
