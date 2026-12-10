import AppKit
import ApplicationServices

/// Performs explicit full-screen and Split View actions through macOS Accessibility.
@MainActor
enum CompanionNativeWindowAction {
    private static let supportedIdentifiers: Set<String> = [
        "window.fullscreen",
        "window.fullscreen.enter",
        "window.fullscreen.exit",
        "window.split.left",
        "window.split.right",
    ]

    static func supports(_ identifier: String) -> Bool {
        supportedIdentifiers.contains(identifier)
    }

    /// Returns nil on success, otherwise a message suitable for the Companion status line.
    static func perform(_ identifier: String) -> String? {
        guard supports(identifier), let action = CompanionCapabilities.windowActions[identifier] else {
            return "Unknown window action"
        }
        guard ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= action.minimumMacOS else {
            return "This window action requires macOS \(action.minimumMacOS) or later"
        }
        guard CompanionAccessibilityAuthorizer.shared.isTrusted() else {
            return "Allow EspDesktop in Privacy & Security → Accessibility"
        }
        guard let app = NSWorkspace.shared.frontmostApplication else {
            return "No active Mac app"
        }

        let application = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(application, 0.2)

        if identifier == "window.fullscreen" ||
            identifier == "window.fullscreen.enter" || identifier == "window.fullscreen.exit" {
            guard let window = element(application, kAXFocusedWindowAttribute) else {
                if identifier == "window.fullscreen" { return replayFullScreenShortcut() }
                return "The active app has no accessible window"
            }
            guard let isFullScreen = attribute(window, "AXFullScreen") as? Bool else {
                if identifier == "window.fullscreen" { return replayFullScreenShortcut() }
                return "The active window does not support full screen"
            }
            let shouldBeFullScreen: Bool
            switch identifier {
            case "window.fullscreen": shouldBeFullScreen = !isFullScreen
            case "window.fullscreen.enter": shouldBeFullScreen = true
            default: shouldBeFullScreen = false
            }
            guard isFullScreen != shouldBeFullScreen else { return nil }
            let target: CFTypeRef = shouldBeFullScreen ? kCFBooleanTrue : kCFBooleanFalse
            let result = AXUIElementSetAttributeValue(window, "AXFullScreen" as CFString, target)
            if result == .success { return nil }
            if identifier == "window.fullscreen" { return replayFullScreenShortcut() }
            return "The active window could not change full-screen mode"
        }

        switch invokeMenu(paths: action.menuPaths, application: application, pid: app.processIdentifier) {
        case true?: return nil
        case false?: return "macOS could not start Split View"
        case nil: return "Split View is unavailable for the active window"
        }
    }

    /// Returns nil when the app does not expose an enabled matching command.
    static func performTilingMenu(_ identifier: String) -> Bool? {
        guard !supports(identifier),
              let action = CompanionCapabilities.windowActions[identifier], !action.menuPaths.isEmpty,
              ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= action.minimumMacOS,
              CompanionAccessibilityAuthorizer.shared.isTrusted(),
              let app = NSWorkspace.shared.frontmostApplication else { return nil }
        let application = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(application, 0.2)
        return invokeMenu(paths: action.menuPaths, application: application, pid: app.processIdentifier)
    }

    private static func invokeMenu(paths: [[String]], application: AXUIElement, pid: pid_t) -> Bool? {
        guard let menuBar = element(application, kAXMenuBarAttribute) else {
            return nil
        }
        let deadline = Date().addingTimeInterval(1)
        func children(of node: AXUIElement) -> [AXUIElement] {
            guard Date() < deadline,
                  let nodes = attribute(node, kAXChildrenAttribute) as? [AXUIElement] else { return [] }
            return nodes.flatMap { child in
                if attribute(child, kAXRoleAttribute) as? String == kAXMenuRole {
                    return attribute(child, kAXChildrenAttribute) as? [AXUIElement] ?? []
                }
                return [child]
            }
        }

        guard let item = resolve(
            paths: localizedMenuPaths(paths),
            roots: children(of: menuBar),
            children: children,
            deadline: deadline
        ) else {
            return nil
        }
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
            return false
        }
        return AXUIElementPerformAction(item, kAXPressAction as CFString) == .success
    }

    private static func replayFullScreenShortcut() -> String? {
        guard CompanionKeyboardShortcut(actionIdentifier: "window.fullscreen")?.replay() == true else {
            return "The active window could not change full-screen mode"
        }
        return nil
    }

    private static func localizedMenuPaths(_ paths: [[String]]) -> [[String]] {
        let appKitBundle = Bundle(for: NSMenu.self)
        guard let tableURL = appKitBundle.url(forResource: "MenuCommands", withExtension: "loctable"),
              let data = try? Data(contentsOf: tableURL),
              let table = try? PropertyListSerialization.propertyList(from: data, options: [], format: nil)
                as? [String: [String: Any]] else {
            return paths
        }
        let translationsByLocalization = table.filter { $0.key != "LocProvenance" }.compactMapValues { values -> [String: String]? in
            guard !values.isEmpty else { return nil }
            return values.compactMapValues { $0 as? String }
        }
        return localizedMenuPaths(
            paths,
            translationsByLocalization: translationsByLocalization,
            preferredLocalizations: Locale.preferredLanguages
        )
    }

    static func localizedMenuPaths(
        _ paths: [[String]],
        translationsByLocalization: [String: [String: String]],
        preferredLocalizations: [String]
    ) -> [[String]] {
        let preferred = Bundle.preferredLocalizations(
            from: Array(translationsByLocalization.keys),
            forPreferences: preferredLocalizations
        )
        let localizations = preferred + translationsByLocalization.keys
            .filter { !preferred.contains($0) }
            .sorted()
        let localizedPaths = localizations.flatMap { localization in
            paths.map { path in
                path.map { translationsByLocalization[localization]?[$0] ?? $0 }
            }
        }
        // Apps can use a per-app macOS language that differs from EspDesktop's.
        // Try every AppKit localization before English paths for third-party menus.
        var seen = Set<[String]>()
        return (localizedPaths + paths).filter { seen.insert($0).inserted }
    }

    private static func resolve(
        paths: [[String]],
        roots: [AXUIElement],
        children: (AXUIElement) -> [AXUIElement],
        deadline: Date
    ) -> AXUIElement? {
        func find(in candidates: [AXUIElement], paths: [[String]]) -> AXUIElement? {
            guard !paths.isEmpty, Date() < deadline else { return nil }
            for candidate in candidates {
                guard Date() < deadline,
                      let title = attribute(candidate, kAXTitleAttribute) as? String else { continue }
                let matches = paths.filter { $0.first == title }
                guard !matches.isEmpty else { continue }
                if matches.contains(where: { $0.count == 1 }),
                   attribute(candidate, kAXEnabledAttribute) as? Bool == true {
                    return candidate
                }
                let remaining = matches.filter { $0.count > 1 }.map { Array($0.dropFirst()) }
                if !remaining.isEmpty, let match = find(in: children(candidate), paths: remaining) {
                    return match
                }
            }
            return nil
        }
        return find(in: roots, paths: paths)
    }

    private static func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
        return value
    }

    private static func element(_ parent: AXUIElement, _ name: String) -> AXUIElement? {
        guard let value = attribute(parent, name), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }
}
