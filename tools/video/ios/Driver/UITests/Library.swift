import XCTest

/// The Retro Player steps every video shares: launch, the Library sheet, a game's first track, the Files picker.
/// One demo album as run.mjs passes it (VIDEO_DEMO, from the demo-albums branch's manifest — nothing hard-coded).
struct DemoAlbum {
    let album: String, system: String, files: [String], chip: String?, m3u: String?, tracks: [String]
    var zip: String { album + ".zip" }
}

extension VideoCase {
    static let appId = "com.joshcough.nightroll.player.dev"
    var demo: [DemoAlbum] {
        let raw = ProcessInfo.processInfo.environment["VIDEO_DEMO"] ?? "[]"
        let list = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [[String: Any]] ?? []
        return list.map { DemoAlbum(album: $0["album"] as? String ?? "", system: $0["system"] as? String ?? "", files: $0["files"] as? [String] ?? [],
                                    chip: $0["chip"] as? String, m3u: $0["m3u"] as? String, tracks: $0["tracks"] as? [String] ?? []) }
    }
    /// The demo album whose music file comes with an .m3u of the given extension's kind (e.g. "nsf").
    func demoAlbum(chip ext: String) -> DemoAlbum? { demo.first { $0.chip?.hasSuffix("." + ext) ?? false } }
    /// The page's own elements only (the web view), never the picker's or the system's.
    var web: XCUIElement { app.webViews.firstMatch }
    var importButton: XCUIElement { web.buttons.matching(NSPredicate(format: "label CONTAINS 'Import files'")).firstMatch }

    /// Launches the app and waits for the Library and the page's probe (video-hook.js).
    func launchPlayer() {
        app = XCUIApplication(bundleIdentifier: Self.appId)
        app.launch()
        XCTAssertTrue(importButton.waitForExistence(timeout: 120), "the Library")
        XCTAssertTrue(waitUntil(30) { !self.state().isEmpty }, "the page's probe (video-hook.js)")
    }

    /// The Library sheet open on the Library tab (after a track starts, the phone shows the roll).
    func openLibrary() {
        if importButton.isHittable { return }
        let lib = web.buttons["Library"]
        if lib.exists { tap(lib, before: 0.35, after: 0.4) }
        _ = waitUntil(5) { self.importButton.isHittable }
    }

    /// A game's title row (label "Name · System (n)").
    func gameRow(_ album: String) -> XCUIElement { web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", album)).firstMatch }

    /// Opens a game's track list. A tap the app swallows (right after a sheet closes) is retried, and the failed
    /// try is cut out of the video (dropFrom/dropTo), so the viewer sees one tap.
    func openGame(_ album: String) -> XCUIElement? {
        let title = gameRow(album)
        XCTAssertTrue(title.waitForExistence(timeout: 20), album)
        for i in 0..<3 {
            if i > 0 { dropTo() }
            dropFrom()
            tap(title, after: 0.6)
            if let first = firstTrack(of: album, wait: 4) { dropCancel(); return first }
        }
        dropTo()
        return nil
    }
    /// The last dropFrom had no failed tap after it: forget it.
    func dropCancel() {
        if let i = events.lastIndex(where: { ($0["type"] as? String) == "mark" && ($0["name"] as? String) == "dropFrom" }) { events.remove(at: i) }
    }

    /// The game's tracks are the buttons right after its title row's own (play, shuffle, remove) buttons — once the
    /// list has opened: until then the next button is the next game's title ("Name · Chip (4)"), so poll for it.
    func tracks(of album: String, wait: Double) -> [XCUIElement] {
        let header = NSPredicate(format: "label MATCHES %@", ".*\\(\\d+\\)$")
        var found: [XCUIElement] = []
        _ = waitUntil(wait, poll: 0.3) {
            let all = self.web.buttons.allElementsBoundByIndex
            guard let ti = all.firstIndex(where: { $0.label.hasPrefix(album) }) else { return false }
            let skip: Set<String> = ["Play " + album, "Shuffle " + album]
            var out: [XCUIElement] = []
            for b in all[(ti + 1)...] {
                if skip.contains(b.label) || b.label.hasPrefix("Remove ") { continue }
                if header.evaluate(with: b) || b.label == "Recent" { break }
                out.append(b)
            }
            // by label, not by index: the list re-renders (an import finishing, a song starting) and an index-bound
            // element then points at something else with no frame (2026-11-30)
            found = out.map { b in self.web.buttons.matching(NSPredicate(format: "label == %@", b.label)).firstMatch }
            return !out.isEmpty
        }
        return found
    }
    func firstTrack(of album: String, wait: Double) -> XCUIElement? { tracks(of: album, wait: wait).first }

    /// Starts a track and waits (cut from the video) until the console's voice plays it.
    func playTrack(_ track: XCUIElement, what: String) {
        let before = now()["key"] as? String ?? ""
        // the cut starts at the touch: the player opens on the song it held before (a Starters title) for a few frames
        // until the new one loads, and the test's tap call returns after that (2026-11-30, track-names take 9)
        _ = tap(track, after: 0.3, atTouch: { self.mark("waitFrom"); self.music("start") })
        XCTAssertTrue(waitUntil(180, poll: 0.25) { let n = self.now(); return (n["on"] as? Bool ?? false) && (n["key"] as? String ?? "") != before }, what + " plays")
        mark("waitTo")
    }

    /// iOS 26/27's picker (found with run.mjs --explore): a menu first (Choose Files), then Files at Recents the first
    /// time or wherever it was last; Browse opens On My iPhone; in multi-select a tap toggles a file; Open.
    /// captions: false keeps the picker's own steps uncaptioned (a step before the video's start).
    func pickFiles(_ names: [String], pickCaption: (String, String)? = nil, captions: Bool = true) {
        let choose = app.buttons["Choose Files"]
        XCTAssertTrue(choose.waitForExistence(timeout: 15), "the file menu")
        if captions { caption("Choose Files") }
        tap(choose, after: 1.0)
        // Files hides the ending of a type it knows (an .m3u shows as "lantern-keep"): the shown name is the stem then a comma
        // (an exact name wins: the stem alone would also match a playlist when the music file is wanted, take 4)
        let file = { (name: String) -> XCUIElement in
            let exact = self.app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
            return exact.waitForExistence(timeout: 1) ? exact : self.app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", (name as NSString).deletingPathExtension + ",")).firstMatch
        }
        if !file(names[0]).waitForExistence(timeout: 3) {
            if captions { caption("Find your downloads", "Browse › Downloads") }
            // wherever the picker opened (Recents, the Browse root, On My iPhone): one step at a time toward Downloads
            let downloads = app.cells.matching(NSPredicate(format: "label BEGINSWITH 'Downloads,'")).firstMatch
            let onPhone = app.cells["DOC.sidebar.item.On My iPhone"] // the Browse root's row
            for _ in 0..<4 where !file(names[0]).exists {
                if downloads.exists { tapIcon(downloads, after: 0.8) }
                else if onPhone.exists && onPhone.isHittable { tap(onPhone, after: 0.8) }
                else { let b = app.buttons["Browse"]; XCTAssertTrue(b.waitForExistence(timeout: 10), "Browse"); tap(b, after: 0.8) }
                _ = file(names[0]).waitForExistence(timeout: 2) || downloads.waitForExistence(timeout: 2)
            }
        }
        if let (t, s) = pickCaption { caption(t, s) } // shown even with captions: false (a second import skips the steps it already showed)
        let cells = names.map(file)
        for c in cells { XCTAssertTrue(c.waitForExistence(timeout: 10), c.description) }
        for c in cells.sorted(by: { $0.frame.minX < $1.frame.minX }) { tapIcon(c, before: 0.45, after: 0.35) }
        pause(0.6)
        if captions { caption("Then tap Open") }
        let open = app.buttons["Open"]
        XCTAssertTrue(open.waitForExistence(timeout: 10), "Open")
        tap(open, after: 0.3)
    }

    /// Waits for the import screen's Done (not in WebKit's accessibility tree: found by the probe's visible buttons).
    func waitImportDone(_ timeout: Double = 900) -> CGPoint? {
        var pt: CGPoint?
        let ok = waitUntil(timeout, poll: 1) { pt = self.pageButton("Done"); return pt != nil }
        if !ok { dump("import") }
        XCTAssertTrue(ok, "the import finished")
        return pt
    }

    /// The probe's roll geometry (video-hook.js roll()).
    func roll() -> [String: Any] { state()["roll"] as? [String: Any] ?? [:] }
}
