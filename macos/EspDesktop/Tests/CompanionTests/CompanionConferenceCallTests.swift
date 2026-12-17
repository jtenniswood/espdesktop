import XCTest
@testable import Companion

@MainActor
final class CompanionConferenceCallTests: XCTestCase {
    func testOnlySupportedApplicationsCanHandleEachService() {
        let teams = CompanionConferenceCall.Service.teams
        let zoom = CompanionConferenceCall.Service.zoom
        let meet = CompanionConferenceCall.Service.meet
        XCTAssertTrue(teams.supports(bundleIdentifier: "com.microsoft.teams2"))
        XCTAssertTrue(teams.supports(bundleIdentifier: "com.microsoft.teams"))
        XCTAssertFalse(teams.supports(bundleIdentifier: "com.google.Chrome"))
        XCTAssertTrue(zoom.supports(bundleIdentifier: "us.zoom.xos"))
        XCTAssertFalse(zoom.supports(bundleIdentifier: "com.microsoft.teams2"))
        for browser in ["com.apple.Safari", "com.google.Chrome", "com.microsoft.edgemac"] {
            XCTAssertTrue(meet.supports(bundleIdentifier: browser))
        }
        XCTAssertFalse(meet.supports(bundleIdentifier: "com.apple.finder"))
    }

    func testMeetRequiresAnHTTPSMeetingDocument() {
        XCTAssertNotNil(CompanionConferenceCall.meetAddress(URL(string: "https://meet.google.com/abc-defg-hij")))
        for address in [
            "https://meet.google.com/", "http://meet.google.com/abc-defg-hij",
            "https://meet.google.com.example.com/abc-defg-hij",
            "https://meet.google.com:8443/abc-defg-hij",
            "https://example.com/?site=https://meet.google.com/abc-defg-hij",
            "https://name@meet.google.com/abc-defg-hij",
        ] {
            XCTAssertNil(CompanionConferenceCall.meetAddress(URL(string: address)), address)
        }
    }

    func testButtonsMatchPersonalLeaveActions() {
        let caption = CompanionConferenceCall.controlLabel
        XCTAssertTrue(CompanionConferenceCall.Service.teams.isPersonalLeave(caption(" Hang up ")))
        for shortcut in ["Command+Shift+H", "Cmd + Shift + H", "⌘⇧H", "⇧⌘H", "Ctrl+Shift+H"] {
            XCTAssertTrue(CompanionConferenceCall.Service.teams.opensLeaveMenu(caption("Leave (" + shortcut + ")")), shortcut)
            XCTAssertFalse(CompanionConferenceCall.Service.teams.opensLeaveMenu(caption("Leave team (" + shortcut + ")")), shortcut)
        }
        XCTAssertTrue(CompanionConferenceCall.Service.zoom.isPersonalLeave(caption("Leave Meeting (⌘W)")))
        XCTAssertTrue(CompanionConferenceCall.Service.meet.isPersonalLeave(caption("Just leave the call")))
        for service in [CompanionConferenceCall.Service.teams, .zoom, .meet] {
            for title in ["End meeting for all", "End the call for everyone", "Leave team", "Leave channel"] {
                XCTAssertFalse(service.isPersonalLeave(caption(title)), title)
                XCTAssertFalse(service.opensLeaveMenu(caption(title)), title)
            }
        }
    }
}
