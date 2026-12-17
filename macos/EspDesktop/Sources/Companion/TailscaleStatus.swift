import Darwin
import Foundation

enum TailscaleStatus: String, Sendable {
    case connected, connecting, disconnected, unavailable
    case actionRequired = "action_required"

    static func decode(_ data: Data) -> Self {
        struct Status: Decodable {
            let BackendState: String
        }
        switch (try? JSONDecoder().decode(Status.self, from: data))?.BackendState {
        case "Running": return .connected
        case "Starting": return .connecting
        case "Stopped": return .disconnected
        case "NeedsLogin", "NeedsMachineAuth": return .actionRequired
        default: return .unavailable
        }
    }

    static func read() -> Self {
        // Prefer the installed GUI client. A separate Homebrew binary can
        // point at a different daemon even when the GUI client is connected.
        let appBinary = "Tailscale.app/Contents/MacOS/Tailscale"
        let paths = [
            "/Applications/" + appBinary,
            FileManager.default.homeDirectoryForCurrentUser
                .appendingPathComponent("Applications/" + appBinary).path,
            "/opt/homebrew/bin/tailscale",
            "/usr/local/bin/tailscale",
        ]
        guard let path = paths.first(where: FileManager.default.isExecutableFile(atPath:)) else {
            return .unavailable
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = ["status", "--json", "--peers=false"]
        var environment = ProcessInfo.processInfo.environment
        environment["TAILSCALE_BE_CLI"] = "1"
        process.environment = environment
        let output = Pipe()
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        do {
            try process.run()
        } catch {
            return .unavailable
        }

        // Drain the pipe before waiting for exit. Kill a stuck CLI even if it
        // fails to handle SIGTERM so the next sample can clear stale status.
        let deadline = DispatchWorkItem {
            if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        }
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 2, execute: deadline)
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        deadline.cancel()
        guard process.terminationStatus == 0 else { return .unavailable }
        return decode(data)
    }
}
