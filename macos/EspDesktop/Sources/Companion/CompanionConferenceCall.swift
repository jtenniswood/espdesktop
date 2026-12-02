import AppKit
import ApplicationServices

@MainActor
enum CompanionConferenceCall {
    static let capability = "conference_leave"

    enum Service: String {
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
            case .teams: ["hang up", "end call", "leave meeting", "leave the meeting"].contains(label)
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
        guard let suffix = shortcuts.first(where: { label.hasSuffix($0) }) else { return label }
        return String(label.dropLast(suffix.count))
    }

    static func leave(_ service: Service, while isValid: () -> Bool) async -> Bool {
        guard isValid(), let app = NSWorkspace.shared.frontmostApplication,
              let bundleIdentifier = app.bundleIdentifier, service.supports(bundleIdentifier: bundleIdentifier)
        else { return false }

        let application = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(application, 0.2)
        guard let window = elementAttribute(kAXFocusedWindowAttribute, of: application) else { return false }

        func currentWindow() -> AXUIElement? {
            guard !Task.isCancelled, isValid(),
                  NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier else { return nil }
            return elementAttribute(kAXFocusedWindowAttribute, of: application)
        }

        if service == .meet {
            guard let document = webArea(in: window), let address = meetAddress(documentURL(document)) else { return false }
            func sameMeeting() -> Bool {
                guard let focused = currentWindow(), CFEqual(focused, window),
                      let active = webArea(in: focused) else { return false }
                return CFEqual(document, active) && meetAddress(documentURL(active)) == address
            }
            if let choice = findButton(in: document, matching: service.isPersonalLeave) {
                return press(choice, while: sameMeeting)
            }
            guard let leave = findButton(in: document, matching: service.opensLeaveMenu),
                  press(leave, while: sameMeeting) else { return false }
            _ = await waitForChoice(while: sameMeeting) {
                guard let choice = findButton(in: document, matching: service.isPersonalLeave) else { return false }
                return press(choice, while: sameMeeting)
            }
            return true
        }

        func sameWindow() -> Bool {
            guard let focused = currentWindow() else { return false }
            return CFEqual(focused, window)
        }
        // Generic Leave or End controls must be on a window with a meeting toolbar.
        let direct = findButton(in: window, matching: service.isPersonalLeave)
        let leave = direct ?? (findButton(in: window, matching: isMeetingToolbarButton) == nil
            ? nil : findButton(in: window, matching: service.opensLeaveMenu))
        guard let leave, press(leave, while: sameWindow) else { return false }

        // Zoom may open a menu attached to the window or a focused dialog.
        // Select only an explicit personal leave choice.
        let choseLeave = await waitForChoice(while: { currentWindow() != nil }) {
            guard let focused = currentWindow() else { return false }
            let isOriginalWindow = CFEqual(focused, window)
            let isDialog = attribute(kAXSubroleAttribute, of: focused) as? String == kAXDialogSubrole
            guard isOriginalWindow || isDialog else { return false }
            let menu = elementAttribute(kAXFocusedUIElementAttribute, of: application)
            let choice = findButton(in: menu ?? focused, excluding: leave, matching: service.isPersonalLeave)
                ?? findButton(in: focused, excluding: leave, matching: service.isPersonalLeave)
            guard let choice else { return false }
            return press(choice) {
                guard let active = currentWindow() else { return false }
                return CFEqual(active, focused)
            }
        }
        return choseLeave || direct != nil
    }

    private static func isMeetingToolbarButton(_ label: String) -> Bool {
        ["participants", "show participants", "mute", "unmute", "turn camera on", "turn camera off"].contains(label)
            || label.hasPrefix("participants (")
    }

    private static func waitForChoice(while isValid: () -> Bool, choose: () -> Bool) async -> Bool {
        let clock = ContinuousClock()
        let deadline = clock.now.advanced(by: .milliseconds(900))
        repeat {
            guard isValid(), !Task.isCancelled else { return false }
            if choose() { return true }
            try? await Task.sleep(for: .milliseconds(80))
        } while clock.now < deadline
        return false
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

    private static func press(_ element: AXUIElement, while isValid: () -> Bool) -> Bool {
        guard isValid() else { return false }
        return AXUIElementPerformAction(element, kAXPressAction as CFString) == .success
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
