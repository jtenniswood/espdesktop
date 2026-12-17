using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using EspDesktop.Core;

namespace EspDesktop;

internal static class ConferenceCall
{
    private static readonly Condition ButtonCondition = new AndCondition(
        new OrCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem)),
        new PropertyCondition(AutomationElement.IsEnabledProperty, true),
        new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
    private static readonly Condition VisibleDocument = new AndCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document),
        new PropertyCondition(AutomationElement.IsOffscreenProperty, false));

    internal static bool TryLeaveTeams(nint window, Func<bool> allowed)
    {
        if (!allowed()) return false;
        var root = WindowElement(window);
        var explicitLeave = FindButton(root, name => ConferenceControls.TeamsLeaveButton(name, false));
        if (explicitLeave is not null) return TryInvoke(explicitLeave, allowed);
        if (FindButton(root, ConferenceControls.TeamsToolbarButton) is null) return false;
        return TryInvoke(FindButton(root, name => ConferenceControls.TeamsLeaveButton(name, true)), allowed);
    }

    internal static bool TryLeaveZoom(nint window, Func<bool> allowed)
    {
        _ = InputSession.GetWindowThreadProcessId(window, out var zoomProcess);
        nint ActiveZoomWindow()
        {
            var active = InputSession.GetForegroundWindow();
            _ = InputSession.GetWindowThreadProcessId(active, out var pid);
            return zoomProcess != 0 && pid == zoomProcess && allowed() ? active : 0;
        }

        if (ActiveZoomWindow() != window) return false;
        var root = WindowElement(window);
        var leaveMeeting = FindButton(root, name => ConferenceControls.ZoomButton(name, "Leave Meeting"));
        var leave = leaveMeeting;
        // Zoom hosts open the End menu from the meeting toolbar. Select only
        // the personal leave action in that menu.
        if (leave is null && FindButton(root, name =>
            name.StartsWith("Participants", StringComparison.OrdinalIgnoreCase)) is not null)
            leave = FindButton(root, name => ConferenceControls.ZoomButton(name, "Leave") ||
                ConferenceControls.ZoomButton(name, "End"));
        if (!TryInvoke(leave, () => ActiveZoomWindow() == window)) return false;

        var choseLeave = WaitForChoice(() =>
        {
            var active = ActiveZoomWindow();
            if (active == 0) return false;
            var next = FindButton(WindowElement(active), name => ConferenceControls.ZoomButton(name, "Leave Meeting"), leave);
            return TryInvoke(next, () => ActiveZoomWindow() == active);
        }, () => ActiveZoomWindow() != 0);
        return choseLeave || leaveMeeting is not null;
    }

    internal static bool TryLeaveMeet(nint window, Func<bool> allowed)
    {
        var address = ConferenceControls.MeetAddress(WindowsDesktop.ReadBrowserAddressBar(window));
        if (address is null) return false;
        bool SameTab() => allowed() &&
            ConferenceControls.MeetAddress(WindowsDesktop.ReadBrowserAddressBar(window)) == address;
        var root = WindowElement(window);
        var document = root?.FindFirst(TreeScope.Descendants, VisibleDocument);
        var leave = FindButton(document, name => name.Equals("Leave call", StringComparison.OrdinalIgnoreCase));
        if (!TryInvoke(leave, SameTab)) return false;

        // Meet's host dialog can also end the meeting for everyone. Only look
        // for the personal leave choice on the original meeting tab.
        WaitForChoice(() => TryInvoke(FindButton(document, ConferenceControls.MeetLeaveChoice), SameTab), SameTab);
        return true;
    }

    private static bool WaitForChoice(Func<bool> choose, Func<bool> allowed)
    {
        var started = Stopwatch.GetTimestamp();
        do
        {
            if (!allowed()) return false;
            if (choose()) return true;
            Thread.Sleep(75);
        } while (Stopwatch.GetElapsedTime(started) < TimeSpan.FromMilliseconds(900));
        return false;
    }

    private static AutomationElement? WindowElement(nint window) =>
        window == 0 ? null : AutomationElement.FromHandle(window);

    private static AutomationElement? FindButton(AutomationElement? root, Func<string, bool> matches,
        AutomationElement? exclude = null)
    {
        if (root is null) return null;
        try
        {
            foreach (AutomationElement button in root.FindAll(TreeScope.Descendants, ButtonCondition))
            {
                try
                {
                    if (matches(button.Current.Name.Trim()) && (exclude is null || !Automation.Compare(button, exclude)))
                        return button;
                }
                catch (ElementNotAvailableException) { }
            }
        }
        catch (ElementNotAvailableException) { }
        return null;
    }

    private static bool TryInvoke(AutomationElement? button, Func<bool> allowed)
    {
        if (button is null || !allowed()) return false;
        try
        {
            if (!button.TryGetCurrentPattern(InvokePattern.Pattern, out var pattern) || !allowed())
                return false;
            ((InvokePattern)pattern).Invoke();
            return true;
        }
        catch (Exception error) when (error is ElementNotAvailableException or InvalidOperationException or COMException)
        {
            return false;
        }
    }
}
