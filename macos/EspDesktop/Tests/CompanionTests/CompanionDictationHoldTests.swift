import CoreGraphics
import XCTest
@testable import Companion

final class CompanionDictationHoldTests: XCTestCase {
    func testYogurtBindingRequiresEnabledDictationAndRecognizesSupportedKeys() {
        func binding(_ json: String) -> CompanionDictationHold.YogurtBinding? {
            CompanionDictationHold.YogurtBinding(settings: Data(json.utf8))
        }
        XCTAssertEqual(binding(#"{"dictation":{"on":true}}"#), .defaultChord)
        XCTAssertEqual(binding(#"{"dictation":{"on":true,"shortcut":"RightShift"}}"#), .modifier(.rightShift))
        XCTAssertEqual(binding(#"{"dictation":{"on":true,"shortcut":"Fn"}}"#), .modifier(.fn))
        XCTAssertNil(binding(#"{"dictation":{"on":false,"shortcut":"RightShift"}}"#))
        XCTAssertNil(binding(#"{"dictation":{"on":true,"shortcut":"Cmd+K"}}"#))
    }

    func testYogurtRightShiftEmitsTheDeviceBitOnlyOnPress() throws {
        let source = try XCTUnwrap(CGEventSource(stateID: .hidSystemState))
        let (down, up) = try XCTUnwrap(CompanionKeyboardShortcut.DictationModifier.rightShift.events(source: source))
        XCTAssertEqual(down.type, .flagsChanged)
        XCTAssertEqual(up.type, .flagsChanged)
        XCTAssertEqual(down.getIntegerValueField(.keyboardEventKeycode), 60)
        XCTAssertEqual(up.getIntegerValueField(.keyboardEventKeycode), 60)
        XCTAssertEqual(down.flags.rawValue, CGEventFlags.maskShift.rawValue | 4)
        XCTAssertTrue(up.flags.isEmpty)

        let (fnDown, fnUp) = try XCTUnwrap(CompanionKeyboardShortcut.DictationModifier.fn.events(source: source))
        XCTAssertEqual(fnDown.type, .flagsChanged)
        XCTAssertEqual(fnDown.getIntegerValueField(.keyboardEventKeycode), 63)
        XCTAssertEqual(fnDown.flags, .maskSecondaryFn)
        XCTAssertEqual(fnUp.type, .flagsChanged)
        XCTAssertTrue(fnUp.flags.isEmpty)
    }

    func testYogurtChordUsesSelectedKeys() {
        let chord = CompanionKeyboardShortcut.yogurtChord("control+option+d")
        XCTAssertEqual(chord?.keyCode, 2)
        XCTAssertEqual(chord?.flags, [.maskControl, .maskAlternate])
        XCTAssertNotNil(CompanionKeyboardShortcut.yogurtChord("f8"))
        XCTAssertNil(CompanionKeyboardShortcut.yogurtChord("d"))
        XCTAssertEqual(CompanionKeyboardShortcut.yogurtChord("shift+d")?.flags, .maskShift)
    }

    @MainActor
    func testOnlyMatchingHoldCanRenewOrReleaseAndTimeoutReleasesKey() async {
        let session = ObjectIdentifier(self)
        let expired = expectation(description: "Key was released")
        var starts: [String] = []
        let hold = CompanionDictationHold(lease: .milliseconds(100), minimumHold: .zero) { chord, bundleID in
            starts.append(chord + ":" + bundleID)
            return { expired.fulfill() }
        }
        XCTAssertTrue(hold.handle("dictation.hold.yogurt.start", request: "one", from: session))
        XCTAssertFalse(hold.handle("dictation.hold.renew", request: "previous", from: session))
        XCTAssertFalse(hold.handle("dictation.hold.stop", request: "previous", from: session))
        XCTAssertFalse(hold.handle("dictation.hold.superwhisper.start", request: "two", from: session))
        XCTAssertTrue(hold.handle("dictation.hold.renew", request: "one", from: session))
        await fulfillment(of: [expired], timeout: 2)
        XCTAssertFalse(hold.handle("dictation.hold.stop", request: "one", from: session))
        XCTAssertEqual(starts, ["dictation.hold.yogurt.start:so.yogurt.app"])
    }

    @MainActor
    func testQuickReleaseStillSendsOneKeyUpAfterMinimumHold() async {
        let session = ObjectIdentifier(self)
        let ended = expectation(description: "Minimum key hold finished")
        var releases = 0
        let hold = CompanionDictationHold(lease: .seconds(1), minimumHold: .milliseconds(80)) { _, _ in
            { releases += 1; ended.fulfill() }
        }
        XCTAssertFalse(hold.handle("dictation.hold.yogurt.command+d.start", request: "one", from: session))
        XCTAssertTrue(hold.handle("dictation.hold.yogurt.fn.start", request: "one", from: session))
        XCTAssertTrue(hold.handle("dictation.hold.stop", request: "one", from: session))
        XCTAssertFalse(hold.handle("dictation.hold.renew", request: "one", from: session))
        XCTAssertEqual(releases, 0)
        await fulfillment(of: [ended], timeout: 2)
        XCTAssertEqual(releases, 1)
    }

    @MainActor
    func testTeardownStillReleasesKeyAfterOwnerIsDropped() async {
        let session = ObjectIdentifier(self)
        let ended = expectation(description: "Key released after teardown")
        var hold: CompanionDictationHold? = CompanionDictationHold(
            lease: .seconds(1), minimumHold: .milliseconds(80)
        ) { _, _ in
            { ended.fulfill() }
        }
        XCTAssertEqual(hold?.handle("dictation.hold.yogurt.start", request: "one", from: session), true)
        hold?.release(from: session)
        hold = nil
        await fulfillment(of: [ended], timeout: 2)
    }

    @MainActor
    func testOnlyTheDisplayThatStartsAHoldCanRenewOrReleaseIt() {
        let first = ObjectIdentifier(self)
        let secondDisplay = NSObject()
        let second = ObjectIdentifier(secondDisplay)
        var starts = 0
        var releases = 0
        let hold = CompanionDictationHold(minimumHold: .zero) { _, _ in
            starts += 1
            return { releases += 1 }
        }
        let start = "dictation.hold.superwhisper.start"
        XCTAssertTrue(hold.handle(start, request: "same", from: first))
        XCTAssertFalse(hold.handle(start, request: "same", from: second))
        XCTAssertFalse(hold.handle("dictation.hold.renew", request: "same", from: second))
        XCTAssertFalse(hold.handle("dictation.hold.stop", request: "same", from: second))
        hold.release(from: second)
        XCTAssertEqual(starts, 1)
        XCTAssertEqual(releases, 0)
        hold.release(from: first)
        XCTAssertEqual(releases, 1)
        XCTAssertTrue(hold.handle(start, request: "same", from: second))
        hold.release()
        XCTAssertEqual(releases, 2)
    }
}
