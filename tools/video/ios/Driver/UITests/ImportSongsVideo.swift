import XCTest

/// How-to video 1, "Import your songs" — Retro Player, iPhone portrait (YouTube Shorts). Open the app → ＋ Import
/// files… → the three demo albums' zips picked together in Files (our own public-domain music) → the import screen
/// fills → Done → the Library → the first track of each game plays a few seconds → drag the progress line's handle.
/// `node tools/video/ios/run.mjs import-songs` records it; finish-ios.mjs makes the mp4.
final class ImportSongsVideo: VideoCase {
    static let albums = ["Lantern Keep", "Pocket Tides", "Glass Meridian"]
    static let zips = albums.map { $0 + ".zip" }

    func button(_ contains: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", contains)).firstMatch
    }
    /// The page's own buttons only (the web view), never the picker's or the system's.
    var web: XCUIElement { app.webViews.firstMatch }

    func testVideo() {
        app = XCUIApplication(bundleIdentifier: "com.joshcough.nightroll.player.dev")
        app.launch()
        let imp = web.buttons.matching(NSPredicate(format: "label CONTAINS 'Import files'")).firstMatch
        XCTAssertTrue(imp.waitForExistence(timeout: 120), "the Library")
        XCTAssertTrue(waitUntil(30) { !self.state().isEmpty }, "the page's probe (video-hook.js)")
        pause(1.5)
        defer { writeTimeline("import-songs") }

        mark("start")
        card("Night Roll Retro Player", "Import your songs", "Three games, three sound chips — one pick", seconds: 2.6)

        caption("This is your Library", "Everything on this device")
        pause(1.4)
        caption("Tap ＋ Import files…")
        tap(imp)

        pickFiles()

        mark("importStart")
        caption("All three import at once", "Each game fills in as its songs finish")
        // the import sheet is missing from WebKit's accessibility tree (it opens over the Library dialog), so its Done
        // button is found through the probe's list of visible page buttons
        var donePt: CGPoint?
        let ok = waitUntil(900, poll: 1) { donePt = self.pageButton("Done"); return donePt != nil }
        if !ok { dump("import") }
        XCTAssertTrue(ok, "the import finished")
        mark("importEnd")
        pause(0.8)
        caption("All done — tap Done")
        tapAt(donePt!)
        caption("Your games are in the Library")
        pause(1.6)

        for (i, album) in Self.albums.enumerated() {
            openLibrary()
            caption(i == 0 ? album : "Next: " + album, "Tap the game, then its first track")
            let title = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", album)).firstMatch
            XCTAssertTrue(title.waitForExistence(timeout: 20), album)
            pause(0.3)
            // a tap right after a sheet closes can be swallowed (2026-11-30): tap the title again if no track shows
            var first: XCUIElement?
            for _ in 0..<3 where first == nil { tap(title, after: 0.6); first = firstTrack(of: album, wait: 4) }
            guard let first else { dump("tracks"); XCTFail("no first track for " + album); return }
            let before = now()["key"] as? String ?? ""
            tap(first, after: 0.3)
            mark("waitFrom")
            XCTAssertTrue(waitUntil(180, poll: 0.25) { let n = self.now(); return (n["on"] as? Bool ?? false) && (n["key"] as? String ?? "") != before }, album + " plays")
            mark("waitTo")
            if i == 0 {
                caption("It plays through the sound chip it was written for", "and every note lights up on the piano roll")
                pause(4.0)
            } else { pause(3.0) }
        }

        // ---- the progress line's round handle: grab it, drag it ahead
        let bar = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Song position'")).firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "the progress line")
        let f = bar.frame, n = now()
        let len = max(1, n["len"] as? Double ?? 1), sec = n["sec"] as? Double ?? 0
        let from = CGPoint(x: f.minX + f.width * CGFloat(min(1, sec / len)), y: f.midY)
        let to = CGPoint(x: f.minX + f.width * 0.7, y: f.midY)
        caption("Drag the round handle to jump ahead")
        pause(0.5)
        drag(from, to, seconds: 1.4)
        pause(0.6)
        caption("…and it plays on from there")
        pause(2.5)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Import · open the Library · tap play", seconds: 2.6)
    }

    /// The Library sheet open on the Library tab (after a track starts, the phone may show the roll).
    func openLibrary() {
        if web.buttons.matching(NSPredicate(format: "label CONTAINS 'Import files'")).firstMatch.isHittable { return }
        let lib = web.buttons["Library"]
        if lib.exists { tap(lib, before: 0.35, after: 0.4) }
    }

    func firstTrack(of album: String, wait: Double) -> XCUIElement? {
        // the game's tracks are the buttons right after its title row's own (play, shuffle, remove) buttons — once the
        // list has opened: until then the next button is the next game's title ("Name · Chip (4)"), so poll for it
        let header = NSPredicate(format: "label MATCHES %@", ".*\\(\\d+\\)$")
        var found: XCUIElement?
        _ = waitUntil(wait, poll: 0.3) {
            let all = self.web.buttons.allElementsBoundByIndex
            guard let ti = all.firstIndex(where: { $0.label.hasPrefix(album) }) else { return false }
            let skip: Set<String> = ["Play " + album, "Shuffle " + album]
            guard let b = all[(ti + 1)...].first(where: { !skip.contains($0.label) && !$0.label.hasPrefix("Remove ") }) else { return false }
            if header.evaluate(with: b) { return false }
            found = b
            return true
        }
        return found
    }

    /// iOS 26/27's picker (found with run.mjs --explore): a menu first (Choose Files), then Files at Recents the first
    /// time or wherever it was last; Browse opens On My iPhone; in multi-select a tap toggles a file; Open.
    func pickFiles() {
        let choose = app.buttons["Choose Files"]
        XCTAssertTrue(choose.waitForExistence(timeout: 15), "the file menu")
        caption("Choose Files")
        tap(choose, after: 1.0)
        let zip = { (name: String) in self.app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch }
        if !zip(Self.zips[0]).waitForExistence(timeout: 3) {
            caption("Find your downloads", "Browse › Downloads")
            // wherever the picker opened (Recents, the Browse root, On My iPhone): one step at a time toward Downloads
            let downloads = app.cells.matching(NSPredicate(format: "label BEGINSWITH 'Downloads,'")).firstMatch
            let onPhone = app.cells["DOC.sidebar.item.On My iPhone"] // the Browse root's row
            for _ in 0..<4 where !zip(Self.zips[0]).exists {
                if downloads.exists { tap(downloads, after: 0.8) }
                else if onPhone.exists && onPhone.isHittable { tap(onPhone, after: 0.8) }
                else { let b = app.buttons["Browse"]; XCTAssertTrue(b.waitForExistence(timeout: 10), "Browse"); tap(b, after: 0.8) }
                _ = zip(Self.zips[0]).waitForExistence(timeout: 2) || downloads.waitForExistence(timeout: 2)
            }
        }
        caption("Tap each game's zip — all three", "No need to unzip anything")
        let cells = Self.zips.map(zip)
        for c in cells { XCTAssertTrue(c.waitForExistence(timeout: 10), c.description) }
        for c in cells.sorted(by: { $0.frame.minX < $1.frame.minX }) { tap(c, before: 0.45, after: 0.35) }
        pause(0.6)
        caption("Then tap Open")
        let open = app.buttons["Open"]
        XCTAssertTrue(open.waitForExistence(timeout: 10), "Open")
        tap(open, after: 0.3)
    }
}
