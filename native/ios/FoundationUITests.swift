import XCTest

final class FoundationUITests: XCTestCase {
    private let environment = ProcessInfo.processInfo.environment

    private func element(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: identifier).firstMatch
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testLaunchAndRetainDraftOnTabReturn() throws {
        let app = XCUIApplication()
        app.launch()
        let note = element(environment["FOUNDATION_NOTE_ID"] ?? "foundation.note", in: app)
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        note.tap()
        let text = "Synthetic UI smoke"
        note.typeText(text)
        let settings = element(environment["FOUNDATION_SETTINGS_ID"] ?? "foundation.tab.settings", in: app)
        let home = element(environment["FOUNDATION_HOME_ID"] ?? "foundation.tab.home", in: app)
        XCTAssertTrue(settings.waitForExistence(timeout: 5))
        settings.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 5))
        home.tap()
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        XCTAssertTrue(String(describing: note.value).contains(text))
    }

    func testLaunchPerformance() {
        measure(metrics: [XCTApplicationLaunchMetric()]) {
            XCUIApplication().launch()
        }
    }

    override func tearDownWithError() throws {
        if testRun?.hasSucceeded == false {
            let attachment = XCTAttachment(screenshot: XCUIApplication().screenshot())
            attachment.name = "Foundation failure"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}
