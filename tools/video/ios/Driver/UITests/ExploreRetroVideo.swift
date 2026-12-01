import XCTest

/// Not a video: dumps the element tree + a screenshot of every Retro Player screen the 2026-12-01 videos use (first
/// launch, the starter playing, Library, Up next, Tracks, Settings, Help). `node tools/video/ios/run.mjs explore-retro --no-build`
/// (it stops at "no timeline" on purpose; read the dump-* files).
final class ExploreRetroVideo: VideoCase {
    func tapIf(_ e: XCUIElement, _ wait: Double = 6) -> Bool {
        guard e.waitForExistence(timeout: wait), e.isHittable else { return false }
        e.tap(); pause(1.5); return true
    }
    func testVideo() {
        app = XCUIApplication(bundleIdentifier: Self.appId)
        app.launch()
        _ = importButton.waitForExistence(timeout: 90)
        pause(2)
        dump("01-launch")
        _ = tapIf(web.buttons["Close"])
        dump("02-closed")
        _ = tapIf(web.buttons["Play"])
        pause(3)
        dump("03-playing")
        _ = tapIf(web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Now playing'")).firstMatch)
        dump("04-upnext")
        _ = tapIf(web.buttons["Close"])
        _ = tapIf(web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Tracks of this song'")).firstMatch)
        dump("05-tracks")
        _ = tapIf(web.buttons["Close"])
        _ = tapIf(web.buttons["Player settings"])
        dump("06-settings")
        app.swipeUp(); pause(1)
        dump("06b-settings-scrolled")
        _ = tapIf(web.buttons["Help"])
        dump("07-help")
        app.swipeUp(); pause(1)
        dump("07b-help-scrolled")
        _ = tapIf(web.buttons["Library"])
        dump("08-library")
        guard let lk = demoAlbum(chip: "nsf") else { return }
        if importButton.exists { importButton.tap(); pause(1) }
        pickFiles(demo.map { $0.zip }, captions: false)
        if let p = waitImportDone(600) { tapAt(p) }
        pause(1.5)
        dump("09-imported")
        _ = openGame(lk.album)
        dump("10-game")
        if let t = firstTrack(of: lk.album, wait: 3) { t.tap(); pause(4) }
        dump("11-nes-playing")
        _ = tapIf(web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Now playing'")).firstMatch)
        dump("12-upnext-album")
        _ = tapIf(web.buttons["Close"])
        _ = tapIf(web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Tracks of this song'")).firstMatch)
        dump("13-tracks-nes")
        _ = tapIf(web.buttons["Close"])
        _ = tapIf(web.buttons["Library"])
        dump("14-library-full")
        let search = web.searchFields.firstMatch
        if search.exists { dump("15-search-exists") }
        _ = tapIf(web.buttons["Pause"])
    }
}
