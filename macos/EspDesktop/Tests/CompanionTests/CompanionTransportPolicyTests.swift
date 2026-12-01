import XCTest
@testable import Companion

final class CompanionTransportPolicyTests: XCTestCase {
    func testReconnectBackoffGrowsAndCapsWithBoundedJitter() {
        XCTAssertEqual(ReconnectBackoff.delaySeconds(attempt: 0, randomUnit: 0.5), 1)
        XCTAssertEqual(ReconnectBackoff.delaySeconds(attempt: 3, randomUnit: 0.5), 8)
        XCTAssertEqual(ReconnectBackoff.delaySeconds(attempt: 10, randomUnit: 1), 30)
        XCTAssertEqual(ReconnectBackoff.delaySeconds(attempt: -1, randomUnit: 0), 0.8)
    }

    func testMetricsPublishOnlyForMeaningfulChangeOrHeartbeat() {
        let initial = snapshot(generation: 1, cpu: 20, memory: 40, storage: 60, battery: 80, network: 100)
        let noise = snapshot(generation: 2, cpu: 20.4, memory: 40.2, storage: 60.05, battery: 80.5, network: 120)
        let changed = snapshot(generation: 3, cpu: 21, memory: 40, storage: 60, battery: 80, network: 100)

        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(
            previous: nil, current: initial, elapsedSeconds: 0
        ))
        XCTAssertFalse(CompanionConnection.shouldPublishSystemMetrics(
            previous: initial, current: noise, elapsedSeconds: 2
        ))
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(
            previous: initial, current: changed, elapsedSeconds: 2
        ))
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(
            previous: initial, current: noise, elapsedSeconds: 30
        ))
    }

    func testNetworkAddressChangePublishesWithoutWaitingForHeartbeat() {
        let initial = snapshot(generation: 1, cpu: 20, memory: 40, storage: 60, battery: nil, network: nil)
        var changed = initial
        changed.networkInterfaces = [.init(id: "en0", label: "Wi-Fi", address: "192.168.1.10")]
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(previous: initial, current: changed, elapsedSeconds: 2))
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(previous: changed, current: initial, elapsedSeconds: 2))
    }

    func testTailscaleStatusChangesPublishWithoutWaitingForHeartbeat() {
        let initial = snapshot(generation: 1, cpu: 20, memory: 40, storage: 60, battery: nil, network: nil)
        var connected = initial
        connected.tailscaleStatus = .connected
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(previous: initial, current: connected, elapsedSeconds: 2))
        XCTAssertTrue(CompanionConnection.shouldPublishSystemMetrics(previous: connected, current: initial, elapsedSeconds: 2))
    }

    func testTailscaleStatusUsesOnlyTheLocalBackendState() {
        let states: [(String, TailscaleStatus)] = [
            ("Running", .connected), ("Starting", .connecting), ("Stopped", .disconnected),
            ("NeedsLogin", .actionRequired), ("NeedsMachineAuth", .actionRequired),
            ("NoState", .unavailable), ("FutureState", .unavailable),
        ]
        for (backendState, expected) in states {
            let payload = "{\"BackendState\":\"\(backendState)\",\"Other\":[]}"
            XCTAssertEqual(TailscaleStatus.decode(Data(payload.utf8)), expected)
        }
        XCTAssertEqual(TailscaleStatus.decode(Data("failed to query client".utf8)), .unavailable)
        XCTAssertEqual(TailscaleStatus.decode(Data("{}".utf8)), .unavailable)
    }

    private func snapshot(
        generation: UInt32, cpu: Double, memory: Double, storage: Double,
        battery: Double?, network: Double?
    ) -> CompanionSystemMetricsSnapshot {
        CompanionSystemMetricsSnapshot(
            generation: generation,
            cpuUsagePercent: cpu,
            memoryUsagePercent: memory,
            storageUsagePercent: storage,
            batteryPercent: battery,
            networkThroughputKBps: network
        )
    }
}
