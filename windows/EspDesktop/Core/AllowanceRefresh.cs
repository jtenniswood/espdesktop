namespace EspDesktop.Core;

// Accessed by the connected session's event loop. Provider I/O runs independently
// and is collected on the normal publish tick, serializing all wire snapshots.
internal sealed class AllowanceRefresh(
    Func<string, CancellationToken, Task<AllowanceReading[]?>> read,
    CancellationToken sessionToken) : IDisposable
{
    private sealed class Provider(CancellationTokenSource lifetime)
    {
        public CancellationTokenSource Lifetime { get; } = lifetime;
        public Task<AllowanceReading[]?>? Pending { get; set; }
        public DateTimeOffset Next { get; set; }
        public AllowanceReading[] Readings { get; set; } = [];
    }

    private readonly Dictionary<string, Provider> requested = new(StringComparer.Ordinal);
    private bool changed;

    public void Request(IEnumerable<string> providers)
    {
        var desired = providers.ToHashSet(StringComparer.Ordinal);
        foreach (var id in requested.Keys.Where(id => !desired.Contains(id)).ToArray())
        {
            var provider = requested[id];
            changed |= provider.Readings.Length > 0;
            Stop(provider);
            requested.Remove(id);
        }
        foreach (var id in TokenUsage.Providers.Where(desired.Contains))
        {
            if (requested.ContainsKey(id)) continue;
            requested.Add(id, new Provider(CancellationTokenSource.CreateLinkedTokenSource(sessionToken)));
        }
    }

    public AllowanceReading[]? Poll(DateTimeOffset now)
    {
        foreach (var (id, provider) in requested)
        {
            if (provider.Pending is { IsCompleted: true } pending)
            {
                var result = pending.IsCompletedSuccessfully ? pending.Result : null;
                _ = pending.Exception;
                if (result is not null && !provider.Readings.SequenceEqual(result))
                {
                    provider.Readings = result;
                    changed = true;
                }
                provider.Pending = null;
                provider.Next = now.AddMinutes(result is { Length: > 0 } ? 5 : 1);
            }
            if (provider.Pending is null && provider.Next <= now)
            {
                var token = provider.Lifetime.Token;
                provider.Pending = Task.Run(() => read(id, token), token);
            }
        }
        if (!changed) return null;
        changed = false;
        return requested.Values.SelectMany(provider => provider.Readings).ToArray();
    }

    private static void Stop(Provider provider)
    {
        provider.Lifetime.Cancel();
        if (provider.Pending is { } pending)
            _ = pending.ContinueWith(static task => { _ = task.Exception; },
                CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
                TaskScheduler.Default);
        provider.Lifetime.Dispose();
    }

    public void Dispose()
    {
        foreach (var provider in requested.Values) Stop(provider);
        requested.Clear();
    }
}
