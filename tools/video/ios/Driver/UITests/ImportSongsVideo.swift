import XCTest

/// How-to video 1, "Import your songs" — Retro Player, iPhone portrait (YouTube Shorts). Open the app → ＋ Import
/// files… → the three demo albums' zips picked together in Files (our own public-domain music) → the import screen
/// fills → Done → the Library → the first track of each game plays a few seconds → drag the progress line's handle.
/// `node tools/video/ios/run.mjs import-songs` records it; finish-ios.mjs makes the mp4.
final class ImportSongsVideo: VideoCase {

    func testVideo() {
        launchPlayer()
        pause(1.5)
        defer { writeTimeline("import-songs") }

        mark("start")
        card("Night Roll Retro Player", "Import your songs", "Three games, three sound chips — one pick", seconds: 2.6)
        let albums = demo
        XCTAssertEqual(albums.count, 3, "the demo albums (VIDEO_DEMO from run.mjs)")
        // what the viewer needs before the picker: what a game's zip is and what it holds (Josh, v2 review) — the file
        // names are the real ones in each zip
        let rows: [[String]] = albums.map { a in
            let shown = a.files.prefix(2).joined(separator: "\n") + (a.files.count > 2 ? "  …" : "")
            let note = a.m3u != nil ? "the music file + its .m3u playlist (it names the tracks)" : "one ." + ((a.files.first as NSString?)?.pathExtension ?? "spc") + " file per song"
            return [a.system, shown, note]
        } + [["Search the web for your game's soundtrack in these formats."]]
        panel("What's in a zip", "Game music comes as one zip per game — the console's own music files", rows: rows, every: 2.6, tail: 1.4)

        caption("This is your Library", "Everything on this device")
        pause(1.4)
        caption("Tap ＋ Import files…")
        tap(importButton)

        pickFiles(albums.map { $0.zip }, pickCaption: ("Tap each game's zip — all three", "No need to unzip anything"))

        mark("importStart")
        caption("All three import at once", "Each game fills in as its songs finish")
        let donePt = waitImportDone()
        mark("importEnd")
        pause(0.8)
        caption("All done — tap Done")
        tapAt(donePt!)
        // the Library re-renders once more after an import and folds an open game: let that happen off camera (cut)
        mark("waitFrom"); Thread.sleep(forTimeInterval: 4); mark("waitTo")
        caption("Your games are in the Library")
        pause(1.6)

        for (i, album) in albums.map({ $0.album }).enumerated() {
            if i > 0 { music("fade"); pause(0.35) } // the song fades on the roll, before the Library (whose waits are cut)
            openLibrary()
            caption(i == 0 ? album : "Next: " + album, "Tap the game, then its first track")
            pause(0.3)
            guard var first = openGame(album) else { dump("tracks"); XCTFail("no first track for " + album); return }
            if !first.waitForExistence(timeout: 0.5) { guard let again = openGame(album) else { dump("tracks"); XCTFail("no first track for " + album); return }; first = again }
            playTrack(first, what: album)
            // while the roll plays, the caption sits over its title bar: the notes stay in sight
            if i == 0 {
                caption("It plays through the sound chip it was written for", "and every note lights up on the piano roll", y: Band.top)
                pause(4.0)
            } else { caption(album, y: Band.top); pause(3.0) }
        }

        // ---- the progress line's round handle: grab it, drag it ahead
        let bar = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Song position'")).firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "the progress line")
        let f = bar.frame, n = now()
        let len = max(1, n["len"] as? Double ?? 1), sec = n["sec"] as? Double ?? 0
        let from = CGPoint(x: f.minX + f.width * CGFloat(min(1, sec / len)), y: f.midY)
        let to = CGPoint(x: f.minX + f.width * 0.7, y: f.midY)
        caption("Drag the round handle to jump ahead", y: Band.top)
        pause(0.5)
        music("seek", ["window": 1.4 + 2 * 0.4 + 1.5])
        drag(from, to, seconds: 1.4)
        pause(0.6)
        caption("…and it plays on from there", y: Band.top)
        pause(2.5)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Import · open the Library · tap play", seconds: 2.6)
    }
}
