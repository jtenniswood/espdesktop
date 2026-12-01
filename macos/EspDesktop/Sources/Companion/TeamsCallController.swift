import AppKit
import ApplicationServices

// Teams exposes these controls through its call window's accessibility tree.
// Keep the cross-process queries off the main actor.
actor TeamsCallController {
    static let endCallID = "teams.call.end"
    private static let bundleIdentifiers = ["com.microsoft.teams2", "com.microsoft.teams"]

    enum CallControl: Equatable {
        case microphone(muted: Bool)
        case leave

        init?(label: String) {
            let normalized = label.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            // Teams can append a keyboard shortcut to the action name.
            let name = normalized.replacingOccurrences(
                of: #"\s*\((?:(?:command|cmd|⌘)\s*\+?\s*(?:shift|⇧)\s*\+?\s*[mh]|⇧⌘[mh])\)$"#,
                with: "", options: .regularExpression
            )
            switch name {
            case "mute", "mute mic", "mute microphone": self = .microphone(muted: false)
            case "unmute", "unmute mic", "unmute microphone": self = .microphone(muted: true)
            case "leave", "leave call", "leave meeting", "hang up", "end call": self = .leave
            default: return nil
            }
        }
    }

    private struct Call {
        let microphone: AXUIElement
        let leave: AXUIElement
    }

    func microphoneValue() -> Int? {
        guard let call = findCall(),
              case .microphone(let muted) = control(of: call.microphone) else { return nil }
        return muted ? 100 : 0
    }

    func setMicrophoneValue(_ value: Int, isAllowed: @MainActor @Sendable () -> Bool) async -> Bool {
        guard value == 0 || value == 100, let call = findCall(),
              await isAllowed(), !Task.isCancelled,
              case .microphone(let muted) = control(of: call.microphone) else { return false }
        let desired = value == 100
        if muted == desired { return true }
        guard AXUIElementPerformAction(call.microphone, kAXPressAction as CFString) == .success else { return false }

        for _ in 0..<8 {
            do { try await Task.sleep(for: .milliseconds(100)) } catch { return false }
            if control(of: call.microphone) == .microphone(muted: desired) { return true }
        }
        // Teams may have replaced the button when it changed state.
        return microphoneValue() == value
    }

    func endCall(isAllowed: @MainActor @Sendable () -> Bool) async -> Bool {
        guard let call = findCall(), await isAllowed(), !Task.isCancelled,
              control(of: call.leave) == .leave else { return false }
        return AXUIElementPerformAction(call.leave, kAXPressAction as CFString) == .success
    }

    private func findCall() -> Call? {
        guard AXIsProcessTrusted(), !Task.isCancelled else { return nil }
        let clock = ContinuousClock()
        let deadline = clock.now + .milliseconds(750)
        for bundleIdentifier in Self.bundleIdentifiers {
            for app in NSRunningApplication.runningApplications(withBundleIdentifier: bundleIdentifier) {
                let application = AXUIElementCreateApplication(app.processIdentifier)
                AXUIElementSetMessagingTimeout(application, 0.12)
                let windows = attribute(kAXWindowsAttribute, of: application) as? [AXUIElement] ?? []
                for window in windows {
                    var pending = [window]
                    var microphone: AXUIElement?
                    var leave: AXUIElement?
                    while let element = pending.popLast() {
                        guard clock.now < deadline, !Task.isCancelled else { return nil }
                        switch control(of: element) {
                        case .microphone: microphone = microphone ?? element
                        case .leave: leave = leave ?? element
                        case nil: break
                        }
                        // Require both call controls in one window to exclude pre-join and chat controls.
                        if let microphone, let leave { return Call(microphone: microphone, leave: leave) }
                        let children = attribute(kAXChildrenAttribute, of: element) as? [AXUIElement] ?? []
                        pending.append(contentsOf: children.reversed())
                    }
                }
            }
        }
        return nil
    }

    private func control(of element: AXUIElement) -> CallControl? {
        guard attribute(kAXRoleAttribute, of: element) as? String == kAXButtonRole,
              attribute(kAXEnabledAttribute, of: element) as? Bool != false else { return nil }
        for name in [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute] {
            if let label = attribute(name, of: element) as? String,
               let control = CallControl(label: label) { return control }
        }
        return nil
    }

    private func attribute(_ name: String, of element: AXUIElement) -> CFTypeRef? {
        var value: CFTypeRef?
        return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
    }
}
