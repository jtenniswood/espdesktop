import CoreGraphics
import XCTest
@testable import Companion

final class CompanionDictationHoldTests: XCTestCase {
    func testYogurtBindingRequiresEnabledDictationAndRecognizesSupportedKeys() {
        func binding(_ json: String) -> CompanionDictationHold.YogurtBinding? {
            CompanionDictationHold.YogurtBinding(settings: Data(json.utf8))
        }
        XCTAssertEqual(binding(#"{"dictation":{"on":true}}"#), .defaultChord)
        XCTAssertEqual(binding(#"{"dictation":{"on":true,"shortcut":"RightShift"}}"#), .rightShift)
        XCTAssertNil(binding(#"{"dictation":{"on":false,"shortcut":"RightShift"}}"#))
        XCTAssertNil(binding(#"{"dictation":{"on":true,"shortcut":"Cmd+K"}}"#))
    }

    func testYogurtRightShiftEmitsTheDeviceBitOnlyOnPress() throws {
        let source = try XCTUnwrap(CGEventSource(stateID: .hidSystemState))
        let (down, up) = try XCTUnwrap(CompanionKeyboardShortcut.rightShiftEvents(source: source))
        XCTAssertEqual(down.type, .flagsChanged)
        XCTAssertEqual(up.type, .flagsChanged)
        XCTAssertEqual(down.getIntegerValueField(.keyboardEventKeycode), 60)
        XCTAssertEqual(up.getIntegerValueField(.keyboardEventKeycode), 60)
        XCTAssertEqual(down.flags.rawValue, CGEventFlags.maskShift.rawValue | 4)
        XCTAssertTrue(up.flags.isEmpty)
    }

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

    @MainActor
    func testTeardownStillReleasesKeyAfterOwnerIsDropped() async {
        let ended = expectation(description: "Key released after teardown")
        var hold: CompanionDictationHold? = CompanionDictationHold(
            lease: .seconds(1), minimumHold: .milliseconds(80)
        ) { _, _ in
            { ended.fulfill() }
        }
        XCTAssertEqual(hold?.handle("dictation.hold.yogurt.start", request: "one"), true)
        hold?.release()
        hold = nil
        await fulfillment(of: [ended], timeout: 2)
    }
}
