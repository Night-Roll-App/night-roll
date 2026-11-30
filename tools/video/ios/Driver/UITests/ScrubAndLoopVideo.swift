import XCTest

/// How-to video 2, "Scrub and loop" — Retro Player, iPhone portrait. A demo game is imported before the video starts
/// (off camera); on camera: open a song → drag the bottom bar's handle to the middle → pause, drag along the ruler
/// over two bars → ▶ loops just those bars → a tap on the ruler switches the loop off → ⏮ starts the song over.
/// `node tools/video/ios/run.mjs scrub-and-loop`.
final class ScrubAndLoopVideo: VideoCase {

    func playButton() -> XCUIElement { web.buttons.matching(NSPredicate(format: "label == 'Play' OR label == 'Pause'")).firstMatch }

    func testVideo() {
        launchPlayer()
        guard let lk = demoAlbum(chip: "nsf") else { XCTFail("no NES demo album in VIDEO_DEMO"); return }
        // ---- off camera: one demo game into the Library (the video starts at mark("start"))
        tap(importButton)
        pickFiles([lk.zip], captions: false)
        guard let donePt = waitImportDone() else { return }
        tapAt(donePt)
        pause(1.0)
        defer { writeTimeline("scrub-and-loop") }

        mark("start")
        card("Night Roll Retro Player", "Scrub and loop", "Jump anywhere · loop a few bars · start over", seconds: 2.6)

        openLibrary()
        caption("Open a song", "Tap the game, then a track")
        pause(0.6)
        guard let first = openGame(lk.album) else { dump("tracks"); XCTFail("no first track"); return }
        playTrack(first, what: lk.album)
        pause(1.2)

        // ---- the bottom bar: the whole song; its round handle jumps anywhere
        let bar = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Song position'")).firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "the progress line")
        let f = bar.frame, n = now()
        let len = max(1, n["len"] as? Double ?? 1), sec = n["sec"] as? Double ?? 0
        caption("Drag the round handle to the middle", "The bar at the bottom is the whole song", y: Band.top)
        pause(1.2)
        music("seek", ["window": 1.3 + 2 * 0.4 + 1.5])
        drag(CGPoint(x: f.minX + f.width * CGFloat(min(1, sec / len)), y: f.midY), CGPoint(x: f.midX, y: f.midY), seconds: 1.3)
        pause(0.4)
        caption("It plays on from halfway", y: Band.top)
        pause(2.2)

        // ---- the ruler: pause, drag along it over two bars, ▶ loops them
        caption("Pause, then drag along the ruler", "Over the bars you want to loop", y: Band.low)
        _ = tap(playButton(), after: 0.5, atTouch: { self.music("pause") })
        let r = roll()
        guard let bars = r["bars"] as? [[Double]], bars.count >= 3, let ry = r["y"] as? Double, let rh = r["rulerH"] as? Double else { dump("ruler"); XCTFail("no ruler geometry"); return }
        let cursor = r["cursor"] as? Double ?? bars[bars.count / 2][1]
        // the two whole bars that end at the playhead's bar: mid-song. Bars after the playhead were the song's last ones
        // in a short song, and once the loop was off it ran on into the next track (2026-11-30)
        let ci = bars.lastIndex(where: { $0[1] <= cursor + 2 }) ?? (bars.count / 2)
        let k = max(0, min(ci - 1, bars.count - 3))
        let y = ry + rh / 2
        drag(CGPoint(x: bars[k][1] + 2, y: y), CGPoint(x: bars[k + 2][1] - 2, y: y), seconds: 1.1, hold: 0.2)
        pause(0.5)
        let sel = roll()
        if !((sel["sel"] as? [Any])?.count == 3) { dump("selected") }
        caption("Tap ▶ — it loops just those bars", y: Band.low)
        pause(0.4)
        let ab = (roll()["selAB"] as? [Double]) ?? []
        if ab.count != 2 { dump("loop seconds") }
        XCTAssertEqual(ab.count, 2, "the loop's seconds")
        _ = tap(playButton(), after: 0.2, atTouch: { self.music("loop", ["a": ab[0], "b": ab[1]]) })
        mark("waitFrom")
        XCTAssertTrue(waitUntil(60, poll: 0.25) { self.now()["on"] as? Bool ?? false }, "the loop plays")
        mark("waitTo")
        let loopSec = (roll()["selSec"] as? Double) ?? 4
        pause(min(10, max(5, 2 * loopSec + 0.6))) // twice round the loop

        // ---- a tap on the loop switches it off (it stays, dimmed); the back button starts the song over. The tap goes
        // inside the loop: a tap near the song's end jumped there and rolled on into the next track (2026-11-30)
        caption("Tap the loop once to switch it off", y: Band.low)
        pause(0.5)
        let r2 = roll()
        let ry2 = (r2["y"] as? Double ?? ry) + rh / 2
        let span = r2["sel"] as? [Any] ?? []
        let sx = span.count == 3 ? ((span[0] as? Double ?? 0) + (span[1] as? Double ?? 0)) / 2 : (bars[k][1] + bars[k + 2][1]) / 2
        tapAt(CGPoint(x: sx, y: ry2), after: 1.2, atTouch: { self.music("seek", ["window": 1.5]) })
        let prev = web.buttons["Previous track"]
        caption("The back button starts the song over", y: Band.top)
        pause(0.4)
        _ = tap(prev, after: 0.4, atTouch: { self.music("seek", ["window": 1.5]) })
        pause(2.6)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Drag to jump · drag the ruler to loop · back to start over", seconds: 2.6)
    }
}
