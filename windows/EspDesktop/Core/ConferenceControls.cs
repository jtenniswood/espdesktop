namespace EspDesktop.Core;

internal static class ConferenceControls
{
    internal const string TeamsEnd = "teams.call.end";
    internal const string ZoomLeave = "zoom.call.leave";
    internal const string MeetLeave = "meet.call.leave";
    internal const string Capability = "conference_leave";

    internal static bool IsTeams(string? executable) =>
        executable?.ToLowerInvariant() is "ms-teams.exe" or "teams.exe";

    internal static bool TeamsLeaveButton(string label, bool hasMeetingToolbar) =>
        label.ToLowerInvariant() is "hang up" or "end call" or "leave meeting" or "leave the meeting" ||
        (hasMeetingToolbar && label.Equals("Leave", StringComparison.OrdinalIgnoreCase));

    internal static bool TeamsToolbarButton(string label) =>
        label.ToLowerInvariant() is "mute" or "unmute" or "participants" or "show participants";

    internal static Uri? MeetAddress(string? address)
    {
        if (string.IsNullOrWhiteSpace(address)) return null;
        if (!address.Contains("://", StringComparison.Ordinal)) address = "https://" + address;
        var url = SafeActions.WebUrl(address, decode: false);
        return url is { Scheme: "https", IdnHost: "meet.google.com", IsDefaultPort: true } &&
            url.AbsolutePath.Length > 1 ? url : null;
    }

    internal static bool ZoomButton(string name, string label)
    {
        name = name.Trim();
        foreach (var suffix in new[] { " (Alt+Q)", ", Alt+Q", " Alt+Q" })
            if (name.EndsWith(suffix, StringComparison.OrdinalIgnoreCase))
                return name[..^suffix.Length].Equals(label, StringComparison.OrdinalIgnoreCase);
        return name.Equals(label, StringComparison.OrdinalIgnoreCase);
    }

    internal static bool MeetLeaveChoice(string name) =>
        name.Equals("Just leave the call", StringComparison.OrdinalIgnoreCase) ||
        name.Equals("Just leave", StringComparison.OrdinalIgnoreCase);
}
