import XCTest

/// Not a video: dumps the element tree + a screenshot at each step of the import flow (VIDEO_OUT/dump-*), for
/// finding the way around a screen while a video test is written. `node tools/video/ios/run.mjs --explore --no-build`.
/// Every step is tolerant: a missing element is a dump to read, not a failure.
final class ExploreVideo: VideoCase {
    func tapIf(_ e: XCUIElement, _ wait: Double = 8) -> Bool {
        guard e.waitForExistence(timeout: wait) else { return false }
        e.tap(); pause(2); return true
    }
    func testExplore() {
        app = XCUIApplication(bundleIdentifier: "com.joshcough.nightroll.player.dev")
        app.launch()
        let imp = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Import files'")).firstMatch
        XCTAssertTrue(imp.waitForExistence(timeout: 90))
        pause(2)
        imp.tap(); pause(2)
        _ = tapIf(app.buttons["Choose Files"])
        pause(2)
        dump("3-files")
        _ = tapIf(app.buttons["Browse"], 4)
        dump("4-browse")
        _ = tapIf(app.staticTexts["On My iPhone"], 4) || tapIf(app.cells.containing(.staticText, identifier: "On My iPhone").firstMatch, 2)
        dump("5-onphone")
        _ = tapIf(app.staticTexts["Downloads"], 4) || tapIf(app.cells.containing(.staticText, identifier: "Downloads").firstMatch, 2)
        dump("6-downloads")
        _ = tapIf(app.cells.matching(NSPredicate(format: "label BEGINSWITH 'Glass Meridian'")).firstMatch, 3)
        dump("7-one")
        for z in ["Glass Meridian.zip", "Lantern Keep.zip", "Pocket Tides.zip"] { _ = tapIf(app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", z)).firstMatch, 3) }
        dump("9-picked")
    }
}
