import XCTest
@testable import Companion

final class TeamsCallControllerTests: XCTestCase {
    func testMapsTeamsActionsToCurrentMicrophoneState() {
        XCTAssertEqual(TeamsCallController.CallControl(label: " Mute mic "), .microphone(muted: false))
        XCTAssertEqual(TeamsCallController.CallControl(label: "Unmute microphone (⌘+Shift+M)"), .microphone(muted: true))
        XCTAssertEqual(TeamsCallController.CallControl(label: "Unmute (⇧⌘M)"), .microphone(muted: true))
    }

    func testMatchesCallActionsWithoutMatchingOtherTeamsControls() {
        XCTAssertEqual(TeamsCallController.CallControl(label: "Leave (Command+Shift+H)"), .leave)
        XCTAssertEqual(TeamsCallController.CallControl(label: "Hang up"), .leave)
        for label in ["Mute all", "Mute notifications", "Unmute participant", "Leave team", "End meeting"] {
            XCTAssertNil(TeamsCallController.CallControl(label: label), label)
        }
    }
}
