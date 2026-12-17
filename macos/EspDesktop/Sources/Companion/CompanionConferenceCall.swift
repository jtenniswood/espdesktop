import AppKit
import ApplicationServices

// Accessibility queries can block while another app responds. Keep them off the UI actor.
actor CompanionConferenceCall {
    static let shared = CompanionConferenceCall()
    private var leaving = false

    private struct Meeting {
        let process: pid_t
        let application: AXUIElement
        let window: AXUIElement
        let isValid: @MainActor @Sendable () -> Bool
    }

    static let capability = "conference_leave"

    enum Service: String, Sendable {
        case teams = "teams.call.end"
        case zoom = "zoom.call.leave"
        case meet = "meet.call.leave"

        func supports(bundleIdentifier: String) -> Bool {
            switch self {
            case .teams: ["com.microsoft.teams2", "com.microsoft.teams"].contains(bundleIdentifier)
            case .zoom: bundleIdentifier == "us.zoom.xos"
            case .meet: ["com.apple.Safari", "com.google.Chrome", "com.microsoft.edgemac"].contains(bundleIdentifier)
            }
        }

        func isPersonalLeave(_ label: String) -> Bool {
            switch self {
            case .teams: ["hang up", "end call", "leave call", "leave meeting", "leave the meeting"].contains(label)
            case .zoom: label == "leave meeting"
            case .meet: ["just leave", "just leave the call"].contains(label)
            }
        }

        func opensLeaveMenu(_ label: String) -> Bool {
            switch self {
            case .teams: label == "leave"
            case .zoom: label == "leave" || label == "end"
            case .meet: label == "leave call"
            }
        }
    }

    static func meetAddress(_ url: URL?) -> URL? {
        guard let url, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme?.lowercased() == "https", parts.host?.lowercased() == "meet.google.com",
              parts.port == nil || parts.port == 443, parts.user == nil, parts.password == nil,
              parts.path.count > 1 else { return nil }
        return url
    }

    static func controlLabel(_ label: String) -> String {
        let label = label.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let shortcuts = [" (alt+q)", " (command+w)", " (⌘w)", " (ctrl+shift+h)"]
        if let suffix = shortcuts.first(where: { label.hasSuffix($0) }) {
            return String(label.dropLast(suffix.count))
        }
        return label.replacingOccurrences(
            of: #"\s*\((?:(?:command|cmd|⌘)\s*\+?\s*(?:shift|⇧)\s*\+?\s*h|⇧⌘h)\)$"#,
            with: "", options: .regularExpression
        )
    }

    func leave(_ service: Service, while isValid: @escaping @MainActor @Sendable () -> Bool) async -> Bool {
        guard !leaving else { return false }
        leaving = true
        defer { leaving = false }

        let process = await MainActor.run { () -> pid_t? in
            guard isValid(), let app = NSWorkspace.shared.frontmostApplication,
                  let bundleIdentifier = app.bundleIdentifier, service.supports(bundleIdentifier: bundleIdentifier)
            else { return nil }
            return app.processIdentifier
        }
        guard let process, !Task.isCancelled else { return false }
        let application = AXUIElementCreateApplication(process)
        AXUIElementSetMessagingTimeout(application, 0.2)
        guard let window = Self.elementAttribute(kAXFocusedWindowAttribute, of: application) else { return false }

        let meeting = Meeting(process: process, application: application, window: window, isValid: isValid)
        if service == .meet { return await leaveMeet(meeting) }

        // Generic Leave or End controls must be on a window with a meeting toolbar.
        let direct = Self.findButton(in: window, matching: service.isPersonalLeave)
        let leave = direct ?? (Self.findButton(in: window, matching: Self.isMeetingToolbarButton) == nil
            ? nil : Self.findButton(in: window, matching: service.opensLeaveMenu))
        guard let leave, await press(leave, in: meeting, window: window) else { return false }
        if service == .teams { return true }

        // Zoom may open a menu attached to the meeting window or a focused dialog.
        let deadline = ContinuousClock.now + .milliseconds(900)
        repeat {
            guard let focused = await foregroundWindow(meeting) else { return direct != nil }
            let sameWindow = CFEqual(focused, window)
            let isDialog = Self.attribute(kAXSubroleAttribute, of: focused) as? String == kAXDialogSubrole
            guard sameWindow || isDialog else { return direct != nil }
            let menu = Self.elementAttribute(kAXFocusedUIElementAttribute, of: application)
            let choice = Self.findButton(in: menu ?? focused, excluding: leave, matching: service.isPersonalLeave)
                ?? Self.findButton(in: focused, excluding: leave, matching: service.isPersonalLeave)
            if let choice, await press(choice, in: meeting, window: focused) { return true }
            try? await Task.sleep(for: .milliseconds(80))
        } while ContinuousClock.now < deadline
        return direct != nil
    }

    private func leaveMeet(_ meeting: Meeting) async -> Bool {
        let service = Service.meet
        guard let document = Self.webArea(in: meeting.window),
              let address = Self.meetAddress(Self.documentURL(document)) else { return false }
        if let choice = Self.findButton(in: document, matching: service.isPersonalLeave) {
            return await press(choice, in: meeting, window: meeting.window, document: document, address: address)
        }
        guard let leave = Self.findButton(in: document, matching: service.opensLeaveMenu),
              await press(leave, in: meeting, window: meeting.window, document: document, address: address)
        else { return false }

        // Participants may leave immediately. Hosts may be offered a choice.
        let deadline = ContinuousClock.now + .milliseconds(900)
        repeat {
            guard let active = await foregroundWindow(meeting), CFEqual(active, meeting.window),
                  let current = Self.webArea(in: active), CFEqual(current, document),
                  Self.meetAddress(Self.documentURL(current)) == address else { break }
            if let choice = Self.findButton(in: document, matching: service.isPersonalLeave) {
                return await press(choice, in: meeting, window: active, document: document, address: address)
            }
            try? await Task.sleep(for: .milliseconds(80))
        } while ContinuousClock.now < deadline
        return true
    }

    private func stillForeground(_ meeting: Meeting) async -> Bool {
        let isValid = meeting.isValid
        let process = meeting.process
        return await MainActor.run {
            isValid() && NSWorkspace.shared.frontmostApplication?.processIdentifier == process
        }
    }

    private func foregroundWindow(_ meeting: Meeting) async -> AXUIElement? {
        guard await stillForeground(meeting), !Task.isCancelled else { return nil }
        return Self.elementAttribute(kAXFocusedWindowAttribute, of: meeting.application)
    }

    private func press(_ element: AXUIElement, in meeting: Meeting, window: AXUIElement,
                       document: AXUIElement? = nil, address: URL? = nil) async -> Bool {
        guard let focused = await foregroundWindow(meeting), CFEqual(focused, window) else { return false }
        if let document {
            guard let active = Self.webArea(in: focused), CFEqual(active, document),
                  Self.meetAddress(Self.documentURL(active)) == address else { return false }
        }
        guard await stillForeground(meeting), !Task.isCancelled else { return false }
        return AXUIElementPerformAction(element, kAXPressAction as CFString) == .success
    }

    private static func isMeetingToolbarButton(_ label: String) -> Bool {
        ["participants", "show participants", "mute", "unmute", "turn camera on", "turn camera off"].contains(label)
            || label.hasPrefix("participants (")
    }

    private static func webArea(in window: AXUIElement) -> AXUIElement? {
        find(in: window) { _, role in role == "AXWebArea" }
    }

    private static func documentURL(_ document: AXUIElement) -> URL? {
        let value = attribute(kAXURLAttribute, of: document)
        return value as? URL ?? (value as? String).flatMap(URL.init(string:))
    }

    private static func findButton(in root: AXUIElement, excluding excluded: AXUIElement? = nil,
                                   matching matches: (String) -> Bool) -> AXUIElement? {
        find(in: root) { element, role in
            guard [kAXButtonRole, kAXPopUpButtonRole, kAXMenuItemRole].contains(role),
                  excluded.map({ !CFEqual($0, element) }) ?? true,
                  attribute(kAXEnabledAttribute, of: element) as? Bool != false
            else { return false }
            return [kAXTitleAttribute, kAXDescriptionAttribute].contains { name in
                guard let label = attribute(name, of: element) as? String else { return false }
                return matches(controlLabel(label))
            }
        }
    }

    private static func find(in root: AXUIElement,
                             where matches: (AXUIElement, String) -> Bool) -> AXUIElement? {
        // Bound accessibility queries to keep slow or large apps from delaying
        // the Companion. Visit shallow controls before walking long chat logs.
        let clock = ContinuousClock()
        let deadline = clock.now.advanced(by: .milliseconds(350))
        var elements = [root]
        var index = 0
        while index < elements.count && clock.now < deadline {
            let element = elements[index]
            index += 1
            AXUIElementSetMessagingTimeout(element, 0.15)
            guard let role = attribute(kAXRoleAttribute, of: element) as? String else { continue }
            if matches(element, role) { return element }
            if elements.count < 400, let children = attribute(kAXChildrenAttribute, of: element) as? [AXUIElement] {
                elements.append(contentsOf: children.prefix(400 - elements.count))
            }
        }
        return nil
    }

    private static func elementAttribute(_ name: String, of element: AXUIElement) -> AXUIElement? {
        guard let value = attribute(name, of: element), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }

    private static func attribute(_ name: String, of element: AXUIElement) -> CFTypeRef? {
        var value: CFTypeRef?
        return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
    }
}
