import Foundation

// The session owns transport state. Settings observe events and supply these
// replaceable ports; the transport never depends on SwiftUI or CompanionStore.
@MainActor
protocol CompanionSessionPreferences: AnyObject {
    var panelHost: String { get set }
    var pairingAccount: String { get }
    var hasSavedPairing: Bool { get }
    var newPairingAccount: String { get }
    func allowsPairing(certificateFingerprint: String) -> Bool
    func stringPreference(forKey key: String) -> String?
    func integerPreference(forKey key: String) -> Int
    func setPreference(_ value: Any, forKey key: String)
    func removePreference(forKey key: String)
    func rememberPairingAccount(_ account: String)
}

@MainActor
extension CompanionSessionPreferences {
    var newPairingAccount: String { panelHost }
    func allowsPairing(certificateFingerprint: String) -> Bool { true }
}

@MainActor
protocol CompanionSessionResources: AnyObject {
    var applicationCatalogueReady: Bool { get }
    var applicationCatalogueProvisional: Bool { get }
    func obsControlActions() -> [OBSConnection.CatalogueEntry]
    func folderActions() -> [ApprovedFolder]
    func inputDeviceActions() -> [(id: String, label: String)]
    func appleShortcutActions() -> [AppleShortcut]
    func launchableApps() -> [LaunchableApp]
    func appIconPixels(bundleIdentifier: String, pixelSide: Int) -> Data?
    func focusedCompanionActionIdentifier() async -> String
    func immediateFocusedApplicationIdentifier() -> String?
    func focusedCompanionActionIdentifiers(for targets: [(id: String, url: URL)]) async -> [String]
    func remoteCompanionCatalogues() -> RemoteCompanionCatalogues
    func appleHomeCardActions(for account: String) -> [(id: String, label: String)]
    func performAppleHomeCard(reference: UUID, pairingAccount: String) async -> String
    func performAppleHomeScene(slot: Int, pairingAccount: String) async -> String?
    func performResultStatus(actionIdentifier: String, folderOpenBehavior: String, shortcutAppID: String?) async -> String
    func performGuardedOBSAction(actionIdentifier: String, isValid: @escaping @MainActor () -> Bool) async -> Bool
    func openURL(encodedURL: String, newWindow: Bool) async -> Bool
    func setMediaControlValue(_ value: Int, controlIdentifier: String) async -> Bool
    func setCoughButtonValue(_ value: Int, from session: ObjectIdentifier) -> Bool
    func setOBSFader(_ value: Int, controlIdentifier: String) async -> Bool
    func obsAudioValues() -> [String: Int]
    func setOBSCough(_ value: Int, controlIdentifier: String, from session: ObjectIdentifier) async -> Bool
    func abandonOBSCough(from session: ObjectIdentifier)
}

@MainActor
protocol CompanionSessionCredentials {
    func load(account: String) -> Data?
    func save(_ credential: Data, account: String) -> Bool
}

struct CompanionKeychainCredentials: CompanionSessionCredentials {
    func load(account: String) -> Data? {
        KeychainStore.load(service: KeychainStore.service, account: account)
    }
    func save(_ credential: Data, account: String) -> Bool {
        KeychainStore.save(credential, service: KeychainStore.service, account: account)
    }
}

enum CompanionSessionEvent {
    case connection(message: String, state: CompanionConnectionState, recovery: String?)
    case status(String)
    case capabilities(systemMetrics: Bool)
    case publishCurrentState
}

@MainActor
extension CompanionSessionResources {
    func appleHomeCardActions(for account: String) -> [(id: String, label: String)] { [] }
    func performAppleHomeCard(reference: UUID, pairingAccount: String) async -> String { "not_allowed" }
    func performAppleHomeScene(slot: Int, pairingAccount: String) async -> String? { nil }
    func inputDeviceActions() -> [(id: String, label: String)] { [] }
    func setCoughButtonValue(_ value: Int, from session: ObjectIdentifier) -> Bool { false }
    func immediateFocusedApplicationIdentifier() -> String? { nil }
    var applicationCatalogueReady: Bool { true }
    var applicationCatalogueProvisional: Bool { false }
    func obsControlActions() -> [OBSConnection.CatalogueEntry] { [] }
    func performGuardedOBSAction(actionIdentifier: String, isValid: @escaping @MainActor () -> Bool) async -> Bool { false }
    func setOBSFader(_ value: Int, controlIdentifier: String) async -> Bool { false }
    func obsAudioValues() -> [String: Int] { [:] }
    func setOBSCough(_ value: Int, controlIdentifier: String, from session: ObjectIdentifier) async -> Bool { false }
    func abandonOBSCough(from session: ObjectIdentifier) {}
    func appleShortcutActions() -> [AppleShortcut] { [] }
    func remoteCompanionCatalogues() -> RemoteCompanionCatalogues { .empty }
    func focusedCompanionActionIdentifiers(for targets: [(id: String, url: URL)]) async -> [String] {
        let identifier = await focusedCompanionActionIdentifier()
        return identifier.isEmpty ? [] : [identifier]
    }
}
