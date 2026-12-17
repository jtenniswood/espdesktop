import AppKit
import CoreGraphics
import Foundation

/// Owns the matching key-up even if the panel loses touch or disconnects.
@MainActor
final class CompanionDictationHold {
    static let prefix = "dictation.hold."
    static let yogurtToggle = "dictation.yogurt.toggle"
    private static let yogurtStart = prefix + "yogurt."
    private static let yogurtBundleID = "so.yogurt.app"

    enum YogurtBinding: Equatable {
        case defaultChord
        case modifier(CompanionKeyboardShortcut.DictationModifier)

        private struct Settings: Decodable {
            struct Dictation: Decodable {
                let on: Bool?
                let shortcut: String?
            }
            let dictation: Dictation?
        }

        init?(settings data: Data) {
            guard let dictation = (try? JSONDecoder().decode(Settings.self, from: data))?.dictation,
                  dictation.on == true else { return nil }
            switch dictation.shortcut {
            case nil, "CommandOrControl+Shift+Space", "Command+Shift+Space": self = .defaultChord
            default:
                guard let modifier = dictation.shortcut.flatMap({
                    CompanionKeyboardShortcut.DictationModifier(rawValue: $0.lowercased())
                }) else { return nil }
                self = .modifier(modifier)
            }
        }

        static func current() -> Self? {
            guard let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first,
                  let data = try? Data(contentsOf: folder.appendingPathComponent("Yogurt/settings.json")) else { return nil }
            return Self(settings: data)
        }
    }
    private let lease: Duration
    private let minimumHold: Duration
    private let begin: (String, String) -> (() -> Void)?

    private struct Hold {
        let session: ObjectIdentifier
        let request: String
        let releaseAt: ContinuousClock.Instant
        let releaseKey: () -> Void
    }

    private let clock = ContinuousClock()
    private var hold: Hold?
    private var timer: Task<Void, Never>?
    private var ending = false
    private var tapping = false

    // Both apps can toggle on a quick key press. A started hold must last
    // long enough to use the provider's push-to-talk behaviour.
    init(lease: Duration = .milliseconds(1100), minimumHold: Duration = .milliseconds(650),
         begin: ((String, String) -> (() -> Void)?)? = nil) {
        self.lease = lease
        self.minimumHold = minimumHold
        self.begin = begin ?? { shortcut, bundleID in
            guard !NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).isEmpty else { return nil }
            if bundleID == Self.yogurtBundleID {
                if shortcut == Self.yogurtStart + "start" {
                    // The chord path polls physical key state. The solo-key watcher receives both synthetic edges.
                    guard case .modifier(let modifier) = YogurtBinding.current() else { return nil }
                    return modifier.beginHold()
                }
                return CompanionKeyboardShortcut.DictationModifier(rawValue: shortcut)?.beginHold()
            }
            guard let (keyDown, keyUp) = CompanionKeyboardShortcut(actionIdentifier: shortcut)?.keyEvents() else {
                return nil
            }
            keyDown.post(tap: .cghidEventTap)
            return { keyUp.post(tap: .cghidEventTap) }
        }
    }

    func toggleYogurt(keys: String?) async -> Bool {
        guard hold == nil, !tapping,
              !NSRunningApplication.runningApplications(withBundleIdentifier: Self.yogurtBundleID).isEmpty else {
            return false
        }
        let modifier: CompanionKeyboardShortcut.DictationModifier
        if let keys {
            guard let selected = CompanionKeyboardShortcut.DictationModifier(rawValue: keys) else {
                return CompanionKeyboardShortcut.yogurtChord(keys)?.replay() == true
            }
            modifier = selected
        } else {
            switch YogurtBinding.current() {
            case .defaultChord:
                return CompanionKeyboardShortcut.yogurtChord("command+shift+space")?.replay() == true
            case .modifier(let detected): modifier = detected
            case nil: return false
            }
        }
        guard let release = modifier.beginHold() else { return false }
        tapping = true
        defer {
            release()
            tapping = false
        }
        try? await Task.sleep(for: .milliseconds(60))
        return true
    }

    func handle(_ action: String, request: String, from session: ObjectIdentifier) -> Bool {
        switch action {
        case Self.prefix + "renew":
            guard let hold, hold.session == session, hold.request == request, !ending else { return false }
            schedule(after: lease)
            return true
        case Self.prefix + "stop":
            guard let hold, hold.session == session, hold.request == request else { return false }
            release()
            return true
        default:
            let shortcut: String
            let bundleID: String
            switch action {
            case Self.yogurtStart + "start":
                shortcut = action
                bundleID = Self.yogurtBundleID
            case _ where action.hasPrefix(Self.yogurtStart) && action.hasSuffix(".start"):
                shortcut = String(action.dropFirst(Self.yogurtStart.count).dropLast(".start".count))
                guard CompanionKeyboardShortcut.DictationModifier(rawValue: shortcut) != nil else { return false }
                bundleID = Self.yogurtBundleID
            case Self.prefix + "superwhisper.start":
                shortcut = "shortcut.control+option+shift+space"
                bundleID = "com.superduper.superwhisper"
            default: return false
            }
            guard hold == nil, !tapping, let releaseKey = begin(shortcut, bundleID) else { return false }
            hold = Hold(session: session, request: request, releaseAt: clock.now.advanced(by: minimumHold),
                        releaseKey: releaseKey)
            schedule(after: lease)
            return true
        }
    }

    func release(from session: ObjectIdentifier) {
        guard hold?.session == session else { return }
        release()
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
        // Connection teardown can drop its owner before the final key-up is due.
        timer = Task {
            do {
                try await Task.sleep(for: duration)
            } catch {
                return
            }
            self.release()
        }
    }
}
