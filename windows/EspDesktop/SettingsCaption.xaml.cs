using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Shell;

namespace EspDesktop;

internal sealed partial class SettingsCaption : UserControl
{
    private const double ButtonHeight = 44;
    private const int WmNcHitTest = 0x0084;
    private const int WmNcMouseMove = 0x00A0;
    private const int WmNcLeftButtonDown = 0x00A1;
    private const int WmNcMouseLeave = 0x02A2;
    private const int WmLeftButtonDown = 0x0201;
    private const int HtMaxButton = 9;
    private const uint TrackNonClientLeave = 0x12;
    private readonly Window window;

    public SettingsCaption(Window window)
    {
        this.window = window;
        InitializeComponent();
        Buttons.Height = ButtonHeight;
        Margin = new Thickness(0, SystemParameters.WindowResizeBorderThickness.Top, 0, 0);
        WindowChrome.SetWindowChrome(window, new WindowChrome
        {
            CaptionHeight = ButtonHeight,
            GlassFrameThickness = new Thickness(0),
            NonClientFrameEdges = NonClientFrameEdges.Left | NonClientFrameEdges.Right | NonClientFrameEdges.Bottom
        });
        window.StateChanged += (_, _) =>
        {
            var maximized = window.WindowState == WindowState.Maximized;
            MaximizeButton.Content = maximized ? "\uE923" : "\uE922";
            AutomationProperties.SetName(MaximizeButton, maximized ? "Restore" : "Maximize");
        };
        // HwndSource runs the most recently added hook first. Let Snap Layouts see the maximize
        // button before WindowChrome handles the rest of the title bar.
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
            window.SourceInitialized += (_, _) =>
                ((HwndSource)PresentationSource.FromVisual(window)).AddHook(CaptionMessages);
    }

    private void Minimize(object sender, RoutedEventArgs e) => SystemCommands.MinimizeWindow(window);

    private void Close(object sender, RoutedEventArgs e) => SystemCommands.CloseWindow(window);

    private void ToggleMaximize(object sender, RoutedEventArgs e)
    {
        if (window.WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(window);
        else SystemCommands.MaximizeWindow(window);
    }

    private nint CaptionMessages(nint hwnd, int message, nint wParam, nint lParam, ref bool handled)
    {
        if (message == WmNcHitTest && MaximizeButton.IsVisible &&
            new Rect(MaximizeButton.RenderSize).Contains(MaximizeButton.PointFromScreen(ScreenPoint(lParam))))
        {
            handled = true;
            return HtMaxButton;
        }

        if (message == WmNcMouseMove)
        {
            var overMaximize = wParam == HtMaxButton;
            if (overMaximize && MaximizeButton.Tag is not true)
            {
                var tracking = new MouseTracking { Size = (uint)Marshal.SizeOf<MouseTracking>(), Flags = TrackNonClientLeave, Window = hwnd };
                _ = TrackMouseEvent(ref tracking);
            }
            MaximizeButton.Tag = overMaximize;
        }
        else if (message == WmNcMouseLeave)
        {
            MaximizeButton.Tag = false;
        }
        else if (message == WmNcLeftButtonDown && wParam == HtMaxButton)
        {
            // Route the press to the WPF button so it handles capture and click cancellation.
            var client = ScreenPoint(lParam) - window.PointToScreen(new Point());
            var clientPosition = (int)client.X & 0xFFFF | (int)client.Y << 16;
            handled = true;
            _ = SendMessageW(hwnd, WmLeftButtonDown, 1, clientPosition);
        }

        return 0;
    }

    private static Point ScreenPoint(nint position) => new((short)(long)position, (short)((long)position >> 16));

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseTracking
    {
        public uint Size;
        public uint Flags;
        public nint Window;
        public uint HoverTime;
    }

    [DllImport("user32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool TrackMouseEvent(ref MouseTracking tracking);

    [DllImport("user32.dll", ExactSpelling = true)]
    private static extern nint SendMessageW(nint hwnd, int message, nint wParam, nint lParam);
}
