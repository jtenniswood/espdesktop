import AppKit
import CoreGraphics
import Foundation

/// Owns the matching key-up even if the panel loses touch or disconnects.
@MainActor
final class CompanionDictationHold {
    static let prefix = "dictation.hold."
    private let lease: Duration
    private let minimumHold: Duration
    private let begin: (String, String) -> (() -> Void)?

    private struct Hold {
        let request: String
        let releaseAt: ContinuousClock.Instant
        let releaseKey: () -> Void
    }

    private let clock = ContinuousClock()
    private var hold: Hold?
    private var timer: Task<Void, Never>?
    private var ending = false

    // Both apps can toggle on a quick key press. A started hold must last
    // long enough to use the provider's push-to-talk behaviour.
    init(lease: Duration = .milliseconds(1100), minimumHold: Duration = .milliseconds(650),
         begin: ((String, String) -> (() -> Void)?)? = nil) {
        self.lease = lease
        self.minimumHold = minimumHold
        self.begin = begin ?? { shortcut, bundleID in
            guard !NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).isEmpty,
                  let (keyDown, keyUp) = CompanionKeyboardShortcut(actionIdentifier: shortcut)?.keyEvents() else {
                return nil
            }
            keyDown.post(tap: .cghidEventTap)
            return { keyUp.post(tap: .cghidEventTap) }
        }
    }

    func handle(_ action: String, request: String) -> Bool {
        switch action {
        case Self.prefix + "renew":
            guard hold?.request == request, !ending else { return false }
            schedule(after: lease)
            return true
        case Self.prefix + "stop":
            guard hold?.request == request else { return false }
            release()
            return true
        default:
            let shortcut: String
            let bundleID: String
            switch action {
            case Self.prefix + "yogurt.start":
                shortcut = "shortcut.command+shift+space"
                bundleID = "so.yogurt.app"
            case Self.prefix + "superwhisper.start":
                shortcut = "shortcut.control+option+shift+space"
                bundleID = "com.superduper.superwhisper"
            default: return false
            }
            guard hold == nil, let releaseKey = begin(shortcut, bundleID) else { return false }
            hold = Hold(request: request, releaseAt: clock.now.advanced(by: minimumHold), releaseKey: releaseKey)
            schedule(after: lease)
            return true
        }
    }

    func release() {
        guard let hold else { return }
        ending = true
        let remaining = clock.now.duration(to: hold.releaseAt)
        if remaining > .zero {
            schedule(after: remaining)
            return
        }
        timer?.cancel()
        timer = nil
        self.hold = nil
        ending = false
        hold.releaseKey()
    }

    private func schedule(after duration: Duration) {
        timer?.cancel()
        timer = Task { [weak self] in
            do {
                try await Task.sleep(for: duration)
            } catch {
                return
            }
            self?.release()
        }
    }
}
