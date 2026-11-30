import XCTest

/// How-to video 3, "Track names" — Retro Player, iPhone portrait. The demo NES game's .nsf imported WITHOUT its .m3u
/// → its tracks are only numbers; play one, then import the .m3u on its own → the tracks get their names.
/// `node tools/video/ios/run.mjs track-names`.
final class TrackNamesVideo: VideoCase {

    func testVideo() {
        launchPlayer()
        guard let lk = demoAlbum(chip: "nsf"), let nsf = lk.chip, let m3u = lk.m3u else { XCTFail("no NES demo album in VIDEO_DEMO"); return }
        pause(1.5)
        defer { writeTimeline("track-names") }

        mark("start")
        card("Night Roll Retro Player", "Track names", "Where a game's track names come from", seconds: 1.8)

        caption("First, the music file alone", "Tap ＋ Import files…")
        tap(importButton)
        pickFiles([nsf], pickCaption: ("Pick just the .nsf", "Its .m3u playlist stays behind"))
        mark("importStart")
        caption("Importing…")
        guard let done1 = waitImportDone() else { return }
        mark("importEnd")
        pause(0.3)
        tapAt(done1, after: 0.4)
        // the Library re-renders once more after an import (its job settling) and folds an open game: let that happen
        // off camera (a wait the finisher cuts)
        mark("waitFrom"); Thread.sleep(forTimeInterval: 4); mark("waitTo")

        openLibrary()
        caption("Open the game", "Its tracks are only numbers")
        pause(0.4)
        guard var first = openGame(lk.album) else { dump("tracks"); XCTFail("no tracks"); return }
        pause(1.2)
        if !first.exists { guard let again = openGame(lk.album) else { dump("tracks"); XCTFail("no tracks"); return }; first = again }
        caption("Play one of its tracks")
        playTrack(first, what: "the first track")
        caption("No names — just a number", y: 0.16) // below the ruler: the roll's title bar shows the number
        pause(1.5)
        music("fade"); pause(0.35) // the picker's waits are cut: no song under them

        // ---- the playlist on its own: it names the game's tracks
        openLibrary()
        caption("Now import the .m3u on its own", "The playlist that came with the game")
        pause(0.4)
        let keyBefore = now()["key"] as? String ?? ""
        tap(importButton)
        pickFiles([m3u], pickCaption: ("Pick the playlist", "The page icon — Files hides its .m3u ending"), captions: false)
        // two ways the app takes a lone playlist: right after the game's import (its session still open) it names the
        // tracks at once (2026-11-30, take 5); later it asks first ("Name them")
        var namePt: CGPoint?
        mark("waitFrom")
        let done = waitUntil(30, poll: 0.5) {
            namePt = self.pageButton("Name them")
            return namePt != nil || (self.now()["key"] as? String ?? keyBefore) != keyBefore
        }
        mark("waitTo")
        if !done { dump("m3u") }
        XCTAssertTrue(done, "the playlist named the tracks (or asked to)")
        if let namePt {
            caption("Tap Name them")
            pause(0.6)
            tapAt(namePt, after: 0.8)
        }

        // the open list keeps its old labels until the Library redraws: redraw it off camera (cut), then open the game
        openLibrary()
        dropFrom()
        tap(web.buttons["Library"], before: 0.1, after: 0.6)
        dropTo()
        caption("Every track has its name now")
        _ = openGame(lk.album)
        pause(1.4)
        caption("NES and Game Boy sets need their .m3u playlist — it names the tracks.")
        pause(2.5)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Import the .m3u with its music file", seconds: 1.8)
    }
}
