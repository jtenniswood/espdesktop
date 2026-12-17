import XCTest
@testable import Companion

final class CompanionDictationHoldTests: XCTestCase {
    @MainActor
    func testOnlyMatchingHoldCanRenewOrReleaseAndTimeoutReleasesKey() async {
        let expired = expectation(description: "Key was released")
        var starts: [String] = []
        let hold = CompanionDictationHold(lease: .milliseconds(100), minimumHold: .zero) { chord, bundleID in
            starts.append(chord + ":" + bundleID)
            return { expired.fulfill() }
        }
        XCTAssertTrue(hold.handle("dictation.hold.yogurt.start", request: "one"))
        XCTAssertFalse(hold.handle("dictation.hold.renew", request: "previous"))
        XCTAssertFalse(hold.handle("dictation.hold.stop", request: "previous"))
        XCTAssertFalse(hold.handle("dictation.hold.superwhisper.start", request: "two"))
        XCTAssertTrue(hold.handle("dictation.hold.renew", request: "one"))
        await fulfillment(of: [expired], timeout: 2)
        XCTAssertFalse(hold.handle("dictation.hold.stop", request: "one"))
        XCTAssertEqual(starts, ["shortcut.command+shift+space:so.yogurt.app"])
    }

    @MainActor
    func testQuickReleaseStillSendsOneKeyUpAfterMinimumHold() async {
        let ended = expectation(description: "Minimum key hold finished")
        var releases = 0
        let hold = CompanionDictationHold(lease: .seconds(1), minimumHold: .milliseconds(80)) { _, _ in
            { releases += 1; ended.fulfill() }
        }
        XCTAssertTrue(hold.handle("dictation.hold.superwhisper.start", request: "one"))
        XCTAssertTrue(hold.handle("dictation.hold.stop", request: "one"))
        XCTAssertFalse(hold.handle("dictation.hold.renew", request: "one"))
        XCTAssertEqual(releases, 0)
        await fulfillment(of: [ended], timeout: 2)
        XCTAssertEqual(releases, 1)
    }
}
