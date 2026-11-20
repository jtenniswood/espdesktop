import AppKit
import SwiftUI

private enum CompanionSettingsField: Hashable {
    case panelHost, pairingCode
}

private enum CompanionSettingsPage: String, CaseIterable, Identifiable {
    // Retain the saved selection identifiers from earlier versions.
    case connection, applications, folders, appleShortcuts, appleHome, obs, updates, help

    var id: String { rawValue }
    var title: String {
        switch self {
        case .connection: return "Displays"
        case .applications: return "Apps"
        case .folders: return "Folders"
        case .obs: return "OBS"
        case .appleShortcuts: return "Shortcuts"
        case .appleHome: return "Apple Home"
        case .updates: return "Updates"
        case .help: return "Support"
        }
    }
    var icon: String {
        switch self {
        case .connection: return "display"
        case .applications: return "square.grid.2x2"
        case .folders: return "folder"
        case .obs: return "video"
        case .appleShortcuts: return "bolt"
        case .appleHome: return "house"
        case .updates: return "arrow.triangle.2.circlepath"
        case .help: return "questionmark.circle"
        }
    }
}

private enum CompanionPairingStep {
    case address, requestingCode, code, connecting, connected
}

struct CompanionCapsuleButton: ViewModifier {
    func body(content: Content) -> some View {
        if #available(macOS 14.0, *) {
            content.buttonBorderShape(.capsule)
        } else {
            // Keep the native bordered control on macOS 13, with pill-shaped edges.
            content.clipShape(Capsule())
        }
    }
}

private struct CompanionSetupHeading: View {
    let step: Int
    let title: String
    let summary: String

    var body: some View {
        VStack(spacing: 8) {
            Text("Step \(step) of 3")
                .font(.callout)
                .foregroundStyle(.secondary)
            Text(title)
                .font(.title.weight(.semibold))
            Text(summary)
                .font(.callout)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .multilineTextAlignment(.center)
    }
}

private struct CompanionInfoButton: View {
    let title: String
    let information: String
    @State private var showingInformation = false

    var body: some View {
        Button {
            showingInformation = true
        } label: {
            Image(systemName: "info.circle")
                .foregroundStyle(.secondary)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel("About \(title)")
        .onHover { showingInformation = $0 }
        .popover(isPresented: $showingInformation, arrowEdge: .bottom) {
            Text(information)
                .font(.callout)
                .fixedSize(horizontal: false, vertical: true)
                .padding(16)
                .frame(width: 280, alignment: .leading)
        }
    }
}

private struct CompanionPermissionRow: View {
    let title: String
    let information: String
    @Binding var isEnabled: Bool
    var isAvailable = true

    var body: some View {
        HStack(spacing: 6) {
            Text(title)
            CompanionInfoButton(title: title, information: information)
            Spacer()
            Toggle(title, isOn: $isEnabled)
                .labelsHidden()
                .toggleStyle(SwitchToggleStyle(tint: .accentColor))
                .disabled(!isAvailable)
                .accessibilityHint(information)
        }
    }
}

private struct CompanionAccessibilityRow: View {
    var body: some View {
        HStack {
            Text("Enable Keyboard Shortcuts")
                .help("Accessibility access is required to let your display send keyboard shortcuts to this Mac.")
            Spacer()
            Button {
                // Leave the SwiftUI control transaction before opening another app.
                DispatchQueue.main.async {
                    CompanionAccessibilityAuthorizer.shared.requestAccess()
                }
            } label: {
                Text("Open Settings")
                    .padding(.horizontal, 8)
                    .padding(.vertical, 6)
            }
            .buttonStyle(.bordered)
            .modifier(CompanionCapsuleButton())
        }
    }
}

private struct OnboardingWindowTitle: NSViewRepresentable {
    let hidden: Bool

    func makeNSView(context: Context) -> TitleView { TitleView() }
    func updateNSView(_ view: TitleView, context: Context) {
        view.hideTitle = hidden
    }

    final class TitleView: NSView {
        var hideTitle = false {
            didSet { updateTitle() }
        }
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            updateTitle()
        }
        private func updateTitle() {
            DispatchQueue.main.async { [weak self] in
                guard let self, let window = self.window else { return }
                let visibility: NSWindow.TitleVisibility = self.hideTitle ? .hidden : .visible
                if window.titleVisibility != visibility { window.titleVisibility = visibility }
            }
        }
    }
}

private struct CompanionPairingActions: View {
    let finishLabel: String
    let openSetup: () -> Bool
    let onComplete: () -> Void
    @State private var failedToOpenSetup = false

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Button(finishLabel, action: onComplete)
                    .buttonStyle(.bordered)
                Button("Configure Screen") {
                    if openSetup() {
                        onComplete()
                    } else {
                        failedToOpenSetup = true
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(.blue)
            }
            if failedToOpenSetup {
                Label("Could not open the display’s setup wizard.", systemImage: "exclamationmark.circle")
                    .font(.callout)
                    .foregroundStyle(.orange)
            }
        }
    }
}

private struct CompanionOnboarding: View {
    @ObservedObject var store: CompanionStore
    let onComplete: () -> Void
    @State private var accessibilityGranted = false

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                CompanionSetupHeading(
                    step: 3,
                    title: "You’re connected",
                    summary: "Choose what to enable on your Mac, then configure your screen."
                )

                GroupBox {
                    VStack(alignment: .leading, spacing: 16) {
                        if !accessibilityGranted {
                            CompanionAccessibilityRow()
                            Divider()
                        }
                        CompanionPermissionRow(
                            title: "Launch at login",
                            information: "Open EspDesktop automatically when you sign in to your Mac.",
                            isEnabled: store.launchAtLoginBinding(),
                            isAvailable: store.supportsLaunchAtLogin
                        )
                        Text(store.supportsLaunchAtLogin
                             ? store.launchAtLoginMessage
                             : "Install EspDesktop in Applications to enable automatic startup.")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(12)
                }

                CompanionPairingActions(finishLabel: "Finish", openSetup: store.openPanelSetup, onComplete: onComplete)
            }
            .controlSize(.large)
            .frame(maxWidth: 380)
            .padding(.horizontal, 24)
            .padding(.vertical, 36)
            .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .windowBackgroundColor))
        .onAppear { refreshAccessibilityStatus() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            refreshAccessibilityStatus()
        }
    }

    private func refreshAccessibilityStatus() {
        accessibilityGranted = CompanionAccessibilityAuthorizer.shared.hasAccess
    }

}

struct CompanionSettings: View {
    @ObservedObject var store: CompanionStore
    @StateObject private var discovery = CompanionDiscovery()
    @State private var manualAddress = false
    @State private var customizingApplications: Bool?
    @State private var selectedDisplayID: String?
    @State private var selectedUSBPort: String?
    @State private var usbPorts: [String] = []
    @State private var findingNetworkDisplay: CompanionDisplay?
    @State private var showingWifiOff = false
    @State private var findingUSBDisplay: CompanionDisplay?
    @State private var usbDisplayNotFound: CompanionDisplay?
    @State private var displayToConfigure: CompanionDisplay?
    @State private var networkAddress = ""
    @State private var showingNetworkAddress = false
    @State private var pairingCode = ""
    @State private var displayToForget: CompanionDisplay?
    @State private var confirmingRestartSetup = false
    @State private var folderToRemove: ApprovedFolder?
    @State private var accessibilityGranted = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pairingStep: CompanionPairingStep = .address
    @State private var pairingPrompt: CompanionPairingPrompt = .unavailable
    @State private var pairingFlowActive = false
    @State private var pairingFlowError = ""
    @State private var appleHomeDisplayID: UUID?
    @State private var selectedPageID = CompanionSettingsPage.connection.rawValue
    @FocusState private var focusedField: CompanionSettingsField?

    var body: some View {
        let showingSupport = store.requestedSettingsDestination == .support
        Group {
            switch CompanionSetupRoute.resolve(
                completed: store.onboardingCompleted,
                showingHelp: showingSupport,
                hasSavedPairing: store.hasSavedPairing,
                pairingInProgress: pairingFlowActive,
                pairingConnected: pairingStep == .connected
            ) {
            case .settings:
                settingsContent
            case .pairing:
                pairingFlowPage
                    .background(Color(nsColor: .windowBackgroundColor))
                    .onAppear { if !pairingFlowActive { startPairingFlow() } }
            case .preferences:
                CompanionOnboarding(store: store) {
                    store.onboardingCompleted = true
                    finishPairingFlow()
                }
            }
        }
        .background(OnboardingWindowTitle(hidden: !store.onboardingCompleted && !showingSupport))
        .onAppear(perform: applySettingsRequest)
        .task {
            while !Task.isCancelled {
                let ports = CompanionUSBPort.available()
                if ports != usbPorts { usbPorts = ports }
                try? await Task.sleep(for: .seconds(1))
            }
        }
        .task(id: findingNetworkDisplay?.id) {
            guard let display = findingNetworkDisplay else { return }
            let wifiEnabled = await display.connection.prepareWifiForNetworkSwitch()
            guard !Task.isCancelled, display.usesUSB else { return }
            if wifiEnabled == false {
                showingWifiOff = true
                findingNetworkDisplay = nil
                return
            }
            let result: DiscoveredDisplay?
            if let fingerprint = display.certificateFingerprint {
                result = await CompanionDiscovery().findDisplay(
                    fingerprint: fingerprint, timeout: wifiEnabled == true ? .seconds(15) : .seconds(6))
            } else {
                result = nil
            }
            guard !Task.isCancelled, display.usesUSB else { return }
            findingNetworkDisplay = nil
            if let result {
                store.switchDisplayToNetwork(display, discovered: result)
            } else {
                showNetworkAddress(for: display)
            }
        }
        .task(id: findingUSBDisplay?.id) {
            guard let display = findingUSBDisplay else { return }
            let previous = display.panelHost
            let port = await store.findUSBPort(for: display, among: CompanionUSBPort.available())
            guard !Task.isCancelled else { return }
            findingUSBDisplay = nil
            guard display.panelHost == previous, store.displays.contains(where: { $0 === display }) else { return }
            if let port {
                store.setDisplayEndpoint(CompanionUSBPort.endpoint(for: port), for: display)
            } else {
                usbDisplayNotFound = display
            }
        }
        .alert("Paired USB display not found", isPresented: Binding(
            get: { usbDisplayNotFound != nil },
            set: { if !$0 { usbDisplayNotFound = nil } }
        ), presenting: usbDisplayNotFound) { display in
            ForEach(usbPorts.filter { !store.isUSBPortInUse($0, except: display) }, id: \.self) { port in
                Button(URL(fileURLWithPath: port).lastPathComponent) {
                    store.setDisplayEndpoint(CompanionUSBPort.endpoint(for: port), for: display)
                }
            }
            Button("OK", role: .cancel) {}
        } message: { _ in
            Text("Check the cable and make sure the display is running USB-capable firmware. If your port is listed, you can select it here.")
        }
        .alert("Display Wi-Fi is off", isPresented: $showingWifiOff) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Open Device → System → Wi-Fi to turn it on, then choose Use Network again.")
        }
        .alert("Network address", isPresented: $showingNetworkAddress, presenting: displayToConfigure) { display in
            TextField("IP address or name.local", text: $networkAddress)
            Button("Connect") { store.setDisplayEndpoint(networkAddress, for: display) }
                .disabled(!ConnectionEndpointPolicy.isLocalEndpoint(networkAddress))
            Button("Cancel", role: .cancel) {}
        } message: { _ in
            Text("Enter the network address of this display. Its existing pairing will be used.")
        }
        .onChange(of: store.settingsRequestID) { _ in applySettingsRequest() }
        .onChange(of: store.pairingState) { state in
            guard pairingFlowActive else { return }
            if state == .connected {
                pairingCode = ""
                pairingStep = .connected
            } else if pairingStep == .connecting {
                if store.hasSavedPairingInProgress && !store.canRetryRePairing &&
                    (state == .failed || state == .needsPairing || state == .disconnected) {
                    finishPairingFlow()
                } else if state == .failed {
                    pairingStep = .code
                    pairingFlowError = store.pairingRecoveryMessage
                }
            }
        }
        .onChange(of: pairingStep) { step in
            switch step {
            case .address: focusedField = .panelHost
            case .code: focusedField = .pairingCode
            case .requestingCode, .connecting, .connected: focusedField = nil
            }
        }
    }

    private var settingsContent: some View {
        detailView
            .scrollContentBackground(.hidden)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Color(nsColor: .windowBackgroundColor))
            .background(CompanionSettingsToolbar(selection: selectedPageBinding, showsOBS: obsInstalled).id(obsInstalled))
            .navigationTitle("Settings")
            .overlay(alignment: .bottomTrailing) {
                floatingSupportButton
                    .padding(.trailing, 24)
                    .padding(.bottom, 24)
            }
        .onAppear {
            refreshAccessibilityStatus()
            store.refreshApplications()
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            refreshAccessibilityStatus()
            store.refreshApplications()
        }
        .onChange(of: obsInstalled) { installed in
            if !installed, selectedPageID == CompanionSettingsPage.obs.rawValue {
                selectedPageID = CompanionSettingsPage.connection.rawValue
            }
        }
        .alert("Forget this display?", isPresented: Binding(
            get: { displayToForget != nil },
            set: { if !$0 { displayToForget = nil } }
        ), presenting: displayToForget) { display in
            Button("Cancel", role: .cancel) { displayToForget = nil }
            Button("Forget Display", role: .destructive) {
                displayToForget = nil
                Task { await store.forgetDisplay(display) }
            }
        } message: { display in
            Text("Your Mac will remove its saved pairing with \(display.name). If the display is connected and supports remote reset, it will show a new pairing code.")
        }
        .alert("Restart setup?", isPresented: $confirmingRestartSetup) {
            Button("Cancel", role: .cancel) {}
            Button("Restart Setup", role: .destructive) {
                guard store.displays.count <= 1 else { return }
                Task {
                    if let display = store.displays.first { await store.forgetDisplay(display) }
                    startPairingFlow()
                    selectedPageID = CompanionSettingsPage.connection.rawValue
                    store.requestedSettingsDestination = .displays
                    store.onboardingCompleted = false
                }
            }
        } message: {
            Text("This removes the saved display pairing and starts onboarding again. Your app and folder choices will be kept.")
        }
        .alert("Remove folder?", isPresented: Binding(
            get: { folderToRemove != nil },
            set: { if !$0 { folderToRemove = nil } }
        )) {
            Button("Cancel", role: .cancel) { folderToRemove = nil }
            Button("Remove Folder", role: .destructive) {
                if let folder = folderToRemove { store.removeFolder(folder) }
                folderToRemove = nil
            }
        } message: {
            Text("This folder will no longer be available to your displays. The folder and its files will stay on your Mac.")
        }
    }

    @ViewBuilder private var detailView: some View {
        switch selectedPage {
        case .connection: connectionPage
        case .applications: applicationsPage
        case .folders: foldersPage
        case .obs: OBSSettings(connection: store.obs)
        case .appleShortcuts: appleShortcutsPage
        case .appleHome:
            AppleHomeSceneSettings(home: store.appleHome, displays: store.displays,
                                   selectedDisplayID: appleHomeDisplayID, openDevice: store.openPanelWebServer)
        case .updates: CompanionUpdateSettings(updater: store.updater)
        case .help: helpPage
        }
    }

    private var obsInstalled: Bool {
        store.availableApps.contains { $0.bundleIdentifier == OBSConnection.applicationBundleIdentifier }
    }

    private var selectedPage: CompanionSettingsPage {
        let page = CompanionSettingsPage(rawValue: selectedPageID) ?? .connection
        return page == .obs && !obsInstalled ? .connection : page
    }

    private var selectedPageBinding: Binding<CompanionSettingsPage> {
        Binding(get: { selectedPage }, set: { selectedPageID = $0.rawValue })
    }

    private func applySettingsRequest() {
        switch store.requestedSettingsDestination {
        case .displays:
            selectedPageID = CompanionSettingsPage.connection.rawValue
        case .appleHome:
            selectedPageID = CompanionSettingsPage.appleHome.rawValue
        case .support:
            selectedPageID = CompanionSettingsPage.help.rawValue
        case .addDevice:
            selectedPageID = CompanionSettingsPage.connection.rawValue
            store.requestedSettingsDestination = .displays
            if !pairingFlowActive { startPairingFlow() }
        }
    }

    @ViewBuilder
    private var connectionPage: some View {
        if pairingFlowActive {
            pairingFlowPage
        } else {
            Form {
                ForEach(store.displays) { display in
                    Section {
                        displayCard(display)
                    }
                }
                Section {
                    Button(action: startPairingFlow) {
                        Label("Add Display", systemImage: "plus")
                            .padding(.vertical, 4)
                    }
                    .buttonStyle(.bordered)
                    .modifier(CompanionCapsuleButton())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 4)
                }
                accessibilityAndStartupSections
            }
            .formStyle(.grouped)
        }
    }

    private func displayCard(_ display: CompanionDisplay) -> some View {
        VStack(spacing: 20) {
            VStack(spacing: 10) {
                if display.state != .needsPairing {
                    Toggle(isOn: Binding(
                        get: { display.state == .connected || display.state.isBusy },
                        set: { store.setConnection($0, for: display) }
                    )) {
                        Text("\(display.name) connection")
                    }
                    .labelsHidden()
                    .toggleStyle(SwitchToggleStyle(tint: .accentColor))
                    .controlSize(displaySwitchSize)
                }

                HStack(spacing: 8) {
                    if display.state.isBusy {
                        ProgressView().controlSize(.small).accessibilityHidden(true)
                    }
                    Text(display.state.title)
                        .font(.title.weight(.semibold))
                }

                Text(display.name)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .help(display.panelHost)
                    .textSelection(.enabled)

                connectionMenu(for: display)

                if display.state == .failed || display.state == .needsPairing {
                    Text(display.recoveryMessage)
                        .font(.callout)
                        .foregroundStyle(.secondary)
                }
            }
            HStack(spacing: 12) {
                if display.state == .needsPairing {
                    Button {
                        startRePairing(display)
                    } label: {
                        Label("Re-pair", systemImage: "link")
                            .padding(.vertical, 4)
                    }
                    .modifier(CompanionCapsuleButton())
                }

                Button {
                    store.openPanelWebServer(display)
                } label: {
                    Label(store.openingUSBDisplays.contains(display.id) ? "Opening…" : "Device", systemImage: "display")
                        .padding(.vertical, 4)
                }
                .modifier(CompanionCapsuleButton())
                .disabled(store.openingUSBDisplays.contains(display.id) ||
                          (!display.usesUSB && display.record.host.isEmpty))
                .contextMenu {
                    if display.usesUSB {
                        Button("Open USB Editor") { store.openUSBEditor(display) }
                    }
                }

                if AppleHomeDeviceEditor.asset != nil && !display.usesUSB {
                    Button {
                        appleHomeDisplayID = display.id
                        selectedPageID = CompanionSettingsPage.appleHome.rawValue
                    } label: {
                        Label("Apple Home", systemImage: "house")
                    }
                    .modifier(CompanionCapsuleButton())
                }

                Button(role: .destructive) {
                    displayToForget = display
                } label: {
                    Label("Forget", systemImage: "trash")
                        .padding(.vertical, 4)
                }
                .modifier(CompanionCapsuleButton())
            }
            .buttonStyle(.bordered)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 24)
    }

    private func connectionMenu(for display: CompanionDisplay) -> some View {
        Menu {
            if display.usesUSB {
                Button("Use Network") { findingNetworkDisplay = display }
                    .disabled(findingNetworkDisplay != nil)

                Menu("Change port") {
                    if usbPorts.isEmpty {
                        Text("No USB ports found")
                    }
                    ForEach(usbPorts, id: \.self) { port in
                        let name = URL(fileURLWithPath: port).lastPathComponent
                        if display.record.usbPort == port {
                            Toggle(name, isOn: .constant(true))
                                .disabled(true)
                        } else {
                            Button(name) {
                                store.setDisplayEndpoint(CompanionUSBPort.endpoint(for: port), for: display)
                            }
                            .disabled(findingNetworkDisplay?.id == display.id ||
                                      store.isUSBPortInUse(port, except: display))
                        }
                    }
                }
            } else {
                if display.certificateFingerprint != nil {
                    Button("Use USB") { findingUSBDisplay = display }
                        .disabled(findingUSBDisplay != nil || usbPorts.allSatisfy { store.isUSBPortInUse($0) })
                }
                Button("Update Address") {
                    if findingUSBDisplay?.id == display.id {
                        findingUSBDisplay = nil
                    }
                    showNetworkAddress(for: display)
                }
            }
        } label: {
            if findingUSBDisplay?.id == display.id {
                Label("Finding display…", systemImage: "cable.connector")
            } else if findingNetworkDisplay?.id == display.id {
                Label("Finding display…", systemImage: "network")
            } else {
                Label(display.usesUSB ? "USB" : "Network", systemImage: display.usesUSB ? "cable.connector" : "network")
            }
        }
        .fixedSize()
        .accessibilityLabel("Connection for \(display.name)")
    }

    private func showNetworkAddress(for display: CompanionDisplay) {
        networkAddress = display.record.host
        displayToConfigure = display
        showingNetworkAddress = true
    }

    private var displaySwitchSize: ControlSize {
        #if compiler(>=6.2)
        if #available(macOS 26.0, *) { return .extraLarge }
        #endif
        return .large
    }

    private var pairingFlowPage: some View {
        ScrollView {
            VStack(spacing: 24) {
                CompanionSetupHeading(
                    step: pairingStepNumber,
                    title: pairingStepTitle,
                    summary: pairingStepDescription
                )

                switch pairingStep {
                case .address:
                    VStack(alignment: .leading, spacing: 10) {
                        displaySelection
                            .onAppear { if !manualAddress { discovery.start() } }
                            .onDisappear { discovery.stop() }
                            .onChange(of: manualAddress) { manual in
                                if manual { discovery.stop() } else { discovery.start() }
                            }
                        pairingErrorLabel
                    }
                    .font(.title3)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 8) {
                        if store.onboardingCompleted {
                            Button("Cancel", action: finishPairingFlow)
                        }
                        Button("Continue", action: requestPairingCode)
                            .buttonStyle(.borderedProminent)
                            .tint(.blue)
                            .disabled(!canRequestPairingCode)
                    }
                case .code:
                    VStack(spacing: 14) {
                        CompanionPairingCodeField(code: $pairingCode, letterCount: pairingLetterCount, onSubmit: pairDisplay)
                        pairingErrorLabel
                        HStack(spacing: 8) {
                            Button("Back") {
                                if store.isRePairing {
                                    finishPairingFlow()
                                    return
                                }
                                pairingFlowError = ""
                                pairingStep = .address
                                focusedField = .panelHost
                            }
                            Button("Connect", action: pairDisplay)
                                .buttonStyle(.borderedProminent)
                                .tint(.blue)
                                .disabled(!canPair)
                        }
                        if pairingUsesUSB {
                            Button("Show pairing on display") {
                                pairingCode = ""
                                pairingFlowError = ""
                                pairingStep = .requestingCode
                            }
                            .buttonStyle(.link)
                            .font(.callout)
                        } else {
                            Button("Open pairing webpage") {
                                pairingFlowError = store.openPanelPairing() ? "" : "Could not open the display pairing page."
                            }
                            .buttonStyle(.link)
                            .font(.callout)
                        }
                    }
                case .requestingCode, .connecting:
                    ProgressView()
                        .accessibilityLabel(pairingStep == .requestingCode
                            ? "Requesting a pairing code" : "Connecting to display")
                    if store.onboardingCompleted {
                        Button("Cancel", action: finishPairingFlow)
                    }
                case .connected:
                    if CompanionUSBPort.path(from: store.panelHost) != nil {
                        Button("Done", action: finishPairingFlow)
                            .buttonStyle(.borderedProminent)
                            .tint(.blue)
                    } else {
                        CompanionPairingActions(finishLabel: "Done", openSetup: store.openPanelSetup, onComplete: finishPairingFlow)
                    }
                }
            }
            .controlSize(.large)
            .frame(maxWidth: 380)
            .padding(.horizontal, 24)
            .padding(.vertical, 32)
            .frame(maxWidth: .infinity)
        }
        .task(id: pairingStep) {
            guard pairingStep == .requestingCode else { return }
            let prompt: CompanionPairingPrompt
            if let port = CompanionUSBPort.path(from: store.panelHost) {
                prompt = await CompanionPairingPrompt.request(overUSB: port,
                    expectedFingerprint: store.pairingCertificateFingerprint)
            } else {
                guard let webServer = CompanionStore.panelWebServerURL(from: store.panelHost) else { return }
                prompt = await CompanionPairingPrompt.request(on: webServer)
            }
            guard !Task.isCancelled, pairingFlowActive, pairingStep == .requestingCode else { return }
            pairingPrompt = prompt
            pairingStep = .code
        }
    }

    @ViewBuilder
    private var pairingErrorLabel: some View {
        if !pairingFlowError.isEmpty {
            Label(pairingFlowError, systemImage: "exclamationmark.circle")
                .font(.callout)
                .foregroundStyle(.orange)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var displaySelection: some View {
        if manualAddress {
            TextField("IP address or name.local", text: $store.panelHost)
                .textFieldStyle(.roundedBorder)
                .accessibilityLabel("Display address")
                .focused($focusedField, equals: .panelHost)
                .onSubmit { requestPairingCode() }
            Button("Find displays automatically") {
                manualAddress = false
                selectedDisplayID = nil
            }
            .buttonStyle(.link)
            .font(.callout)
        } else {
            if discovery.displays.isEmpty {
                displayOption(
                    title: discovery.isSearching ? "Searching for displays…" : "Discovery unavailable",
                    subtitle: discovery.message,
                    icon: "exclamationmark.circle",
                    selected: false,
                    searching: discovery.isSearching
                )
                if !discovery.isSearching {
                    Button("Retry discovery") { discovery.stop(); discovery.start() }
                }
            }
            ForEach(usbPorts, id: \.self) { port in
                Button {
                    selectedDisplayID = nil
                    selectedUSBPort = port
                } label: {
                    displayOption(
                        title: "Connect by USB",
                        subtitle: URL(fileURLWithPath: port).lastPathComponent,
                        icon: "cable.connector",
                        selected: selectedUSBPort == port
                    )
                }
                .buttonStyle(.plain)
                .disabled(store.isUSBPortInUse(port))
                .accessibilityAddTraits(selectedUSBPort == port ? .isSelected : [])
            }
            ForEach(discovery.displays) { display in
                let paired = store.isSavedDisplay(fingerprint: display.id)
                Button {
                    selectedUSBPort = nil
                    selectedDisplayID = display.id
                } label: {
                    displayOption(
                        title: display.name,
                        subtitle: paired ? "Already paired" : display.hostname,
                        icon: paired ? "checkmark.circle" : selectedDisplayID == display.id ? "checkmark.circle.fill" : "circle",
                        selected: selectedDisplayID == display.id
                    )
                }
                .buttonStyle(.plain)
                .disabled(paired)
                .accessibilityLabel(paired ? "\(display.name), already paired" : "\(display.name), \(display.hostname)")
                .accessibilityAddTraits(selectedDisplayID == display.id ? .isSelected : [])
            }
            Button {
                manualAddress = true
                selectedUSBPort = nil
                selectedDisplayID = nil
                store.panelDisplayName = ""
                focusedField = .panelHost
            } label: {
                displayOption(
                    title: "Enter address manually",
                    subtitle: "Use an IP address or hostname",
                    icon: "keyboard",
                    selected: false
                )
            }
            .buttonStyle(.plain)
        }
    }

    private func displayOption(title: String, subtitle: String, icon: String, selected: Bool, searching: Bool = false) -> some View {
        HStack(spacing: 12) {
            Group {
                if searching {
                    ProgressView().controlSize(.small)
                        .accessibilityLabel("Searching for displays")
                } else {
                    Image(systemName: icon)
                        .font(.title3)
                        .foregroundStyle(selected ? Color.accentColor : Color.secondary)
                }
            }
            .frame(width: 24)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.body.weight(.medium))
                Text(subtitle).font(.caption).foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 10)
                .fill(selected ? Color.accentColor.opacity(0.1) : Color.primary.opacity(0.04))
        }
        .overlay {
            RoundedRectangle(cornerRadius: 10)
                .strokeBorder(selected ? Color.accentColor : Color.primary.opacity(0.12), lineWidth: 1)
        }
        .contentShape(RoundedRectangle(cornerRadius: 10))
    }

    private var pairingStepNumber: Int {
        switch pairingStep {
        case .address: return 1
        case .requestingCode, .code, .connecting: return 2
        case .connected: return 3
        }
    }

    private var pairingStepTitle: String {
        switch pairingStep {
        case .address: return "Choose your display"
        case .requestingCode: return "Requesting a pairing code"
        case .code: return "Enter pairing code"
        case .connecting: return "Connecting your display"
        case .connected: return "You’re connected"
        }
    }

    private var pairingStepDescription: String {
        switch pairingStep {
        case .address:
            return "Choose a display connected by USB or on your local network."
        case .requestingCode:
            return pairingUsesUSB ? "Requesting pairing over USB." : "Looking for your display on the local network."
        case .code:
            switch pairingPrompt {
            case .code:
                return "Enter the code shown on your display."
            case .reset:
                return "Confirm Reset pairing on the touchscreen, then enter the new code. If the prompt is missing, open Settings → Paired on the display."
            case .unavailable:
                return pairingUsesUSB
                    ? "Tap Pair on the display’s Setup screen, or open pairing in Settings. Enter the code shown."
                    : "Open pairing from the display’s Settings or webpage, then enter the code."
            }
        case .connecting:
            return CompanionUSBPort.path(from: store.panelHost) != nil
                ? "Keep the USB cable connected." : "Keep your Mac and display on the same network."
        case .connected:
            return "Your display is ready to use."
        }
    }

    private var pairingUsesUSB: Bool { CompanionUSBPort.path(from: store.panelHost) != nil }

    private var pairingLetterCount: Int? {
        pairingPrompt.letterCount ?? (pairingUsesUSB ? CompanionPairingInput.shortLength : nil)
    }

    private var canPair: Bool {
        !store.pairingState.isBusy && CompanionPairingInput.isValid(host: store.panelHost, code: pairingCode, letterCount: pairingLetterCount)
    }

    private var canRequestPairingCode: Bool {
        if let selectedUSBPort {
            return usbPorts.contains(selectedUSBPort) && !store.isUSBPortInUse(selectedUSBPort)
        }
        return manualAddress ? CompanionStore.panelWebServerURL(from: store.panelHost) != nil
            : discovery.displays.contains { $0.id == selectedDisplayID && !store.isSavedDisplay(fingerprint: $0.id) }
    }

    private func startPairingFlow() {
        store.resetPairing()
        pairingCode = ""
        selectedDisplayID = nil
        selectedUSBPort = nil
        manualAddress = false
        pairingFlowActive = true
        pairingStep = .address
        pairingFlowError = ""
    }

    private func startRePairing(_ display: CompanionDisplay) {
        guard store.prepareRePairing(display) else { return }
        pairingCode = ""
        pairingFlowActive = true
        pairingFlowError = ""
        pairingStep = .requestingCode
    }

    private func finishPairingFlow() {
        pairingFlowActive = false
        pairingStep = .address
        pairingCode = ""
        store.resetPairing()
    }

    private func requestPairingCode() {
        guard pairingStep == .address else { return }
        if let selectedUSBPort, usbPorts.contains(selectedUSBPort) {
            store.panelHost = CompanionUSBPort.endpoint(for: selectedUSBPort)
            store.panelDisplayName = ""
        } else if !manualAddress {
            guard let display = discovery.displays.first(where: { $0.id == selectedDisplayID }) else { return }
            store.panelHost = display.endpoint
            store.panelDisplayName = display.name
        }
        guard canRequestPairingCode else {
            pairingFlowError = "Enter a valid local IP address or name.local."
            return
        }
        pairingFlowError = ""
        pairingStep = .requestingCode
    }

    private func pairDisplay() {
        guard CompanionPairingInput.normalizedCode(pairingCode, letterCount: pairingLetterCount) != nil else {
            pairingFlowError = "Enter the pairing code shown on the display."
            return
        }
        guard CompanionUSBPort.path(from: store.panelHost) != nil || ConnectionEndpointPolicy.isLocalEndpoint(store.panelHost) else {
            pairingFlowError = "Go back and choose a USB or network display."
            return
        }
        guard !store.pairingState.isBusy else { return }
        pairingFlowError = ""
        pairingStep = .connecting
        store.pair(code: pairingCode)
    }

    private var showingApplicationCustomization: Bool {
        customizingApplications ?? (!store.availableApps.isEmpty && !store.allApplicationsApproved)
    }

    private var applicationsPage: some View {
        Form {
            Section {
                Toggle("All available apps", isOn: Binding(
                    get: { !showingApplicationCustomization },
                    set: { allApps in
                        customizingApplications = !allApps
                        store.setAllApplications(approved: allApps)
                    }
                ))
                .toggleStyle(SwitchToggleStyle(tint: .accentColor))
                .disabled(!store.applicationCatalogueReady)
            } header: {
                HStack(spacing: 6) {
                    Text("Apps")
                    CompanionInfoButton(
                        title: "Apps",
                        information: "All available apps includes every installed app. Switch it off to start with no apps selected, then switch on the apps you want to make available for app cards on your display."
                    )
                }
            }

            if store.availableApps.isEmpty {
                Section {
                    emptyState("No Applications Found", symbol: "app.dashed",
                               detail: "Apps from Applications folders and connected external drives appear here automatically.") {
                        Button("Refresh Applications") { store.refreshApplications(includeExternal: true) }
                    }
                }
            } else if showingApplicationCustomization {
                Section {
                    ForEach(store.availableApps) { application in
                        Toggle(isOn: Binding(
                            get: { store.applicationIsApproved(application) },
                            set: {
                                customizingApplications = true
                                store.setApplication(application, approved: $0)
                            }
                        )) {
                            Text(application.name)
                        }
                        .toggleStyle(SwitchToggleStyle(tint: .accentColor))
                        .padding(.vertical, 2)
                    }
                }
            }
        }
        .formStyle(.grouped)
        .onAppear { store.refreshApplications(includeExternal: true) }
    }

    private var appleShortcutsPage: some View {
        Form {
            Section {
                Toggle("All available shortcuts", isOn: Binding(
                    get: { store.allAppleShortcutsApproved },
                    set: { store.setAllAppleShortcuts(approved: $0, allowColorPrompt: true) }
                ))
                .toggleStyle(SwitchToggleStyle(tint: .accentColor))

                if store.refreshingAppleShortcuts && store.appleShortcuts.isEmpty {
                    ProgressView("Loading Apple Shortcuts…")
                } else if let message = store.appleShortcutMessage {
                    Text(message)
                } else if store.appleShortcuts.isEmpty {
                    Text("Create or add a workflow in the Shortcuts app, then return here.")
                }
                if !store.allAppleShortcutsApproved {
                    ForEach(store.appleShortcuts) { shortcut in
                        Toggle(shortcut.name, isOn: Binding(
                            get: { store.appleShortcutIsApproved(shortcut.id) },
                            set: { store.setAppleShortcut(shortcut, approved: $0, allowColorPrompt: true) }
                        ))
                        .toggleStyle(SwitchToggleStyle(tint: .accentColor))
                        .padding(.vertical, 2)
                    }
                }
                Button("Manage Shortcuts") {
                    guard let gallery = URL(string: "shortcuts://gallery") else { return }
                    NSWorkspace.shared.open(gallery)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .modifier(CompanionCapsuleButton())
            } header: {
                HStack(spacing: 6) {
                    Text("Shortcuts")
                    CompanionInfoButton(
                        title: "Shortcuts",
                        information: """
                        Apple Shortcuts are automations you create or add in the Shortcuts app. \
                        Tap a tile to run one, such as opening your work apps and a project folder together. \
                        Your Mac must be unlocked. Turn off All available shortcuts to choose which ones your display can run.
                        """
                    )
                }
            }
        }
        .formStyle(.grouped)
        .onAppear { store.refreshAppleShortcuts(allowColorPrompt: true) }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            store.refreshAppleShortcuts()
        }
    }

    private var foldersPage: some View {
        Form {
            Section {
                if store.approvedFolders.isEmpty {
                    emptyState("Add Your First Folder", symbol: "folder.badge.plus",
                               detail: "Keep a project, documents, or downloads one tap away on your display.") {
                        Button("Add Folder…") { store.chooseFolder() }
                            .buttonStyle(.borderedProminent)
                            .controlSize(.large)
                            .modifier(CompanionCapsuleButton())
                    }
                } else {
                    ForEach(store.approvedFolders) { folder in
                        HStack(spacing: 10) {
                            Image(systemName: "folder")
                                .foregroundStyle(.secondary)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(folder.name)
                                if store.folderNeedsAccess(folder) {
                                    Label("Folder unavailable", systemImage: "exclamationmark.triangle")
                                        .font(.callout)
                                    Button("Choose Again…") { store.chooseFolder(restoring: folder) }
                                }
                            }
                            Spacer()
                            Button(role: .destructive) { folderToRemove = folder } label: {
                                Image(systemName: "minus.circle")
                            }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Remove \(folder.name)")
                            .help("Remove folder from your display")
                        }
                        .padding(.vertical, 2)
                    }
                    Button("Add Folder…") { store.chooseFolder() }
                        .buttonStyle(.bordered)
                        .controlSize(.large)
                        .modifier(CompanionCapsuleButton())
                }
                if let message = store.folderMessage {
                    Text(message).font(.callout).foregroundStyle(.secondary)
                }
            } header: {
                HStack(spacing: 6) {
                    Text("Folders")
                    CompanionInfoButton(
                        title: "Folders",
                        information: "Add folders you want to open on this Mac from your display. Use them as folder shortcuts for projects, documents, or downloads. Folder paths stay on this Mac."
                    )
                }
            }
        }
        .formStyle(.grouped)
    }

    private func emptyState<Action: View>(
        _ title: String, symbol: String, detail: String,
        @ViewBuilder action: () -> Action
    ) -> some View {
        VStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 32, weight: .regular))
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
            VStack(spacing: 6) {
                Text(title)
                    .font(.title3.weight(.semibold))
                Text(detail)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: 300)
            action()
                .padding(.top, 4)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 16)
        .padding(.vertical, 24)
    }

    @ViewBuilder
    private var accessibilityAndStartupSections: some View {
        Section {
            CompanionPermissionRow(
                title: "Open at Startup",
                information: store.supportsLaunchAtLogin
                    ? (store.launchAtLoginMessage.isEmpty
                       ? "Open EspDesktop automatically after you sign in."
                       : store.launchAtLoginMessage)
                    : "Install EspDesktop in Applications to open it automatically at login.",
                isEnabled: store.launchAtLoginBinding(),
                isAvailable: store.supportsLaunchAtLogin
            )
            .controlSize(.regular)
            .frame(minHeight: 48)
        }
        if !accessibilityGranted {
            Section {
                CompanionAccessibilityRow()
                    .controlSize(.regular)
                    .frame(minHeight: 48)
            }
        }
    }

    private var helpPage: some View {
        Form {
            Section {
                Link("Buy Me a Coffee", destination: CompanionStore.buyMeACoffeeURL)
                    .font(.title2)
                    .help("Contribute to ongoing support and new features")
                Link("Give Feedback", destination: CompanionStore.issuesURL)
                    .font(.title2)
                Link("Get Help", destination: CompanionStore.supportURL)
                    .font(.title2)
            } header: {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Help EspDesktop grow")
                        .font(.title2.weight(.semibold))
                    Text("Your contributions help fund ongoing support and new features.")
                        .font(.title3)
                        .fontWeight(.regular)
                        .foregroundStyle(.secondary)
                }
                .padding(.top, 16)
            }
            Section {
                Link("Privacy Policy", destination: CompanionStore.privacyPolicyURL)
                if store.displays.count <= 1 {
                    Button("Restart Setup") { confirmingRestartSetup = true }
                        .buttonStyle(.link)
                }
            } header: {
                Text("Support")
                    .padding(.top, 16)
            }
        }
        .formStyle(.grouped)
    }

    private var floatingSupportButton: some View {
        Link(destination: CompanionStore.buyMeACoffeeURL) {
            if let supportButtonImage = CompanionArtwork.supportButton {
                Image(nsImage: supportButtonImage)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 171.2, height: 48)
                    .clipShape(Capsule())
                    .contentShape(Capsule())
            } else {
                Label("Buy me a coffee", systemImage: "cup.and.saucer.fill")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(.black.opacity(0.78))
                    .frame(width: 171.2, height: 48)
                    .background(Color(red: 1.0, green: 0.867, blue: 0.0))
                    .clipShape(Capsule())
                    .contentShape(Capsule())
            }
        }
        .buttonStyle(.plain)
        .help("Support EspDesktop by buying me a coffee")
        .accessibilityLabel("Buy me a coffee to support EspDesktop")
    }

    private func refreshAccessibilityStatus() {
        accessibilityGranted = CompanionAccessibilityAuthorizer.shared.hasAccess
    }

}

/// Installs real selectable toolbar items in the hosting window. AppKit owns
/// their layout, selection appearance, accessibility, and light/dark styling.
private struct CompanionSettingsToolbar: NSViewRepresentable {
    @Binding var selection: CompanionSettingsPage
    let showsOBS: Bool

    func makeCoordinator() -> Coordinator { Coordinator(selection: $selection, showsOBS: showsOBS) }

    func makeNSView(context: Context) -> WindowObserver {
        let view = WindowObserver()
        view.onWindowChange = { [weak coordinator = context.coordinator] window in
            coordinator?.attach(to: window)
        }
        return view
    }

    func updateNSView(_ nsView: WindowObserver, context: Context) {
        context.coordinator.selection = $selection
        let selection = self.selection
        context.coordinator.toolbar.selectedItemIdentifier = .init(selection.rawValue)
        context.coordinator.updateSelection()
    }

    static func dismantleNSView(_ nsView: WindowObserver, coordinator: Coordinator) {
        nsView.onWindowChange = nil
        coordinator.attach(to: nil)
    }

    final class WindowObserver: NSView {
        var onWindowChange: ((NSWindow?) -> Void)?

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.onWindowChange?(self.window)
            }
        }
    }

    @MainActor
    final class Coordinator: NSObject, NSToolbarDelegate {
        var selection: Binding<CompanionSettingsPage>
        let toolbar = NSToolbar(identifier: "EspDesktopSettingsNavigation")
        private let pageIdentifiers: [NSToolbarItem.Identifier]
        private weak var window: NSWindow?

        init(selection: Binding<CompanionSettingsPage>, showsOBS: Bool) {
            self.selection = selection
            pageIdentifiers = CompanionSettingsPage.allCases.filter { (showsOBS || $0 != .obs) && (AppleHomeDeviceEditor.asset != nil || $0 != .appleHome) }.map { .init($0.rawValue) }
            super.init()
            toolbar.delegate = self
            toolbar.displayMode = .iconAndLabel
            toolbar.allowsUserCustomization = false
            toolbar.centeredItemIdentifiers = Set(pageIdentifiers)
            toolbar.selectedItemIdentifier = .init(selection.wrappedValue.rawValue)
        }

        func updateSelection() {
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                let identifier = NSToolbarItem.Identifier(self.selection.wrappedValue.rawValue)
                if self.toolbar.selectedItemIdentifier != identifier {
                    self.toolbar.selectedItemIdentifier = identifier
                }
            }
        }

        func attach(to window: NSWindow?) {
            guard self.window !== window else { return }
            if let previous = self.window, previous !== window, previous.toolbar === toolbar {
                previous.toolbar = nil
            }
            self.window = window
            guard let window else { return }
            window.title = "Settings"
            // Keep the native icon-and-label tabs below the centered window title.
            window.toolbarStyle = .preference
            // Match the reference toolbar's neutral grey while retaining native light appearance.
            window.backgroundColor = NSColor(name: nil) { appearance in
                if appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua {
                    return NSColor(srgbRed: 35.0 / 255, green: 35.0 / 255, blue: 35.0 / 255, alpha: 1)
                }
                return .windowBackgroundColor
            }
            window.titlebarAppearsTransparent = true
            window.titlebarSeparatorStyle = .line
            window.toolbar = toolbar
            toolbar.selectedItemIdentifier = .init(selection.wrappedValue.rawValue)
        }

        func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
            pageIdentifiers
        }

        func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
            pageIdentifiers
        }

        func toolbarSelectableItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
            pageIdentifiers
        }

        func toolbar(
            _ toolbar: NSToolbar, itemForItemIdentifier identifier: NSToolbarItem.Identifier,
            willBeInsertedIntoToolbar flag: Bool
        ) -> NSToolbarItem? {
            guard let page = CompanionSettingsPage(rawValue: identifier.rawValue) else { return nil }
            let item = NSToolbarItem(itemIdentifier: identifier)
            item.label = page.title
            item.paletteLabel = page.title
            item.toolTip = "Show \(page.title) settings"
            item.image = NSImage(systemSymbolName: page.icon, accessibilityDescription: page.title)
            item.target = self
            item.action = #selector(selectPage(_:))
            return item
        }

        @objc private func selectPage(_ sender: NSToolbarItem) {
            guard let page = CompanionSettingsPage(rawValue: sender.itemIdentifier.rawValue) else { return }
            selection.wrappedValue = page
        }
    }
}
