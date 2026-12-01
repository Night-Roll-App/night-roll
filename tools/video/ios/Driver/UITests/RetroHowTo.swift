import XCTest

/// The Retro Player 1.0 how-to videos of docs/plans/2026-12-01-how-to-videos.md (Retro 1, 2, 4, 5, 8, 10, 12).
/// iPhone: the sheet (Library / Up next / Tracks / Settings / Help) opens from the top bar's Library button.
/// Steps that only set the stage (importing an album the video is not about) run before mark("start"): cut.
extension VideoCase {
    var sheetOpen: Bool { web.buttons["Up next"].exists && web.buttons["Up next"].isHittable }
    /// The sheet, on one of its tabs.
    func openTab(_ name: String) {
        if !sheetOpen {
            let lib = web.buttons["Library"]
            XCTAssertTrue(lib.waitForExistence(timeout: 10), "the Library button")
            tap(lib, before: 0.35, after: 0.5)
            _ = waitUntil(5) { self.sheetOpen }
        }
        let t = web.buttons[name]
        XCTAssertTrue(t.waitForExistence(timeout: 10), name)
        tap(t, before: 0.35, after: 0.7)
    }
    func closeSheet() {
        let c = web.buttons["Close"]
        if c.exists && c.isHittable { tap(c, before: 0.3, after: 0.7) }
    }
    /// A finger drag along a range input, from where its thumb is to `frac` of its length.
    func slide(_ label: String, to frac: Double, lo: Double, hi: Double, seconds: Double = 1.0) {
        let s = web.sliders[label]
        XCTAssertTrue(s.waitForExistence(timeout: 10), label)
        settle(s)
        let f = s.frame, pad = 10.0
        let x = { (p: Double) -> CGFloat in f.minX + pad + (f.width - 2 * pad) * p }
        // WebKit's range inputs report their value, not a slider position (normalizedSliderPosition throws, 26.5)
        let v = Double(((s.value as? String) ?? "").filter { "0123456789.".contains($0) }) ?? lo
        let cur = max(0, min(1, (v - lo) / (hi - lo)))
        drag(CGPoint(x: x(cur), y: f.midY), CGPoint(x: x(frac), y: f.midY), seconds: seconds)
    }
    /// Imports demo zips with no captions (call it before mark("start"): the whole import is cut).
    func importQuietly(_ zips: [String]) {
        openLibrary()
        tap(importButton)
        pickFiles(zips, captions: false)
        if let p = waitImportDone(600) { tapAt(p) }
        Thread.sleep(forTimeInterval: 4)
    }
    /// Starts a track with no soundtrack event: for videos whose sound the offline render cannot follow (channel
    /// mutes, speed), the finished video stays silent rather than play something the app was not playing.
    func startSilently(_ track: XCUIElement, what: String) {
        let before = now()["key"] as? String ?? ""
        _ = tap(track, after: 0.3, atTouch: { self.mark("waitFrom") })
        XCTAssertTrue(waitUntil(180, poll: 0.25) { let n = self.now(); return (n["on"] as? Bool ?? false) && (n["key"] as? String ?? "") != before }, what + " plays")
        mark("waitTo")
    }
    func playPause() -> XCUIElement { web.buttons.matching(NSPredicate(format: "label == 'Play' OR label == 'Pause'")).firstMatch }
}

/// Retro 1 "Your first minute": open, play the starter piece, the piano roll, the Library.
final class FirstMinuteVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        pause(1.5)
        defer { writeTimeline("first-minute") }
        mark("start")
        card("Night Roll Retro Player", "Your first minute", "Play, watch the notes, find your music", seconds: 2.6)
        caption("This is your Library", "A few starter pieces are ready to play")
        pause(2.4)
        caption("Close it to see the player")
        closeSheet()
        pause(0.8)
        caption("Tap ▶ to play")
        let play = web.buttons["Play"]
        XCTAssertTrue(play.waitForExistence(timeout: 10), "Play")
        tap(play, after: 0.3)
        XCTAssertTrue(waitUntil(30) { self.now()["on"] as? Bool ?? false }, "the starter plays")
        caption("Every note lights up on the piano roll", "as it plays", y: Band.top)
        pause(4.5)
        caption("The title at the top shows what's playing")
        pause(2.2)
        caption("Tap it again to pause", y: Band.top)
        tap(playPause(), after: 0.8)
        caption("Your music lives in the Library", "Tap the button at the top left")
        let lib = web.buttons["Library"]
        tap(lib, before: 0.35, after: 0.8)
        caption("＋ Import files… brings in your own", "NSF · GBS · SPC · VGM · PSF · MIDI · zip")
        pause(3.0)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Library · ▶ · watch the roll", seconds: 2.4)
    }
}

/// Retro 2 "Getting files onto your iPhone": a zip saved in Files (no source shown), the share sheet → Retro Player,
/// then the in-app ＋ Import files… as the other way.
final class GetFilesVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        closeSheet()
        let files = XCUIApplication(bundleIdentifier: "com.apple.DocumentsApp")
        files.activate()
        // Files opens wherever it was: walk to Downloads off camera, so the video starts on the folder
        // one music file, not a zip: 1.0's share-sheet hand-over reads a zip as MIDI and refuses it (hub.js nativeOpenUrl)
        guard let lk = demoAlbum(chip: "nsf"), let chip = lk.chip else { XCTFail("no NES demo album"); return }
        let stem = ((chip as NSString).lastPathComponent as NSString).deletingPathExtension
        let cell = { files.cells.matching(NSPredicate(format: "label BEGINSWITH %@", stem)).firstMatch }
        for _ in 0..<6 where !cell().waitForExistence(timeout: 2) {
            let downloads = files.cells.matching(NSPredicate(format: "label BEGINSWITH 'Downloads,'")).firstMatch
            let onPhone = files.cells["DOC.sidebar.item.On My iPhone"]
            if downloads.exists { downloads.tap() }
            else if onPhone.exists && onPhone.isHittable { onPhone.tap() }
            else if files.buttons["Browse"].exists { files.buttons["Browse"].tap() }
            else if files.navigationBars.buttons.firstMatch.exists { files.navigationBars.buttons.firstMatch.tap() }
        }
        XCTAssertTrue(cell().exists, "the zip in Files › Downloads")
        pause(1.0)
        defer { writeTimeline("get-files") }
        mark("start")
        card("Night Roll Retro Player", "Getting files onto your iPhone", "Files, iCloud Drive and the share sheet", seconds: 2.6)
        caption("Save your music files to Files", "On My iPhone or iCloud Drive")
        pause(3.0)
        caption("Press and hold the file")
        let player = app
        app = files // taps and dumps go to Files until the player opens again
        let c = cell()
        settle(c)
        let f = c.frame, p = CGPoint(x: f.midX, y: f.minY + min(f.width, f.height) * 0.4)
        add("dot", ["x": p.x, "y": p.y])
        pause(0.45)
        at(p).press(forDuration: 1.0)
        add("lift")
        pause(0.8)
        caption("Tap Share")
        let share = files.buttons["Share"]
        if !share.waitForExistence(timeout: 8) { dump("menu") }
        XCTAssertTrue(share.exists, "Share")
        tap(share, after: 1.4)
        caption("Then the Retro Player", "Swipe the app row if it isn't shown")
        let target = files.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Retro'")).firstMatch
        if !target.waitForExistence(timeout: 6) { dump("share") }
        XCTAssertTrue(target.exists, "Retro in the share sheet")
        tap(target, after: 0.3)
        app = player
        mark("importStart")
        caption("It opens the Retro Player and imports")
        let donePt = waitImportDone(120)
        mark("importEnd")
        caption("Tap Done")
        if let d = donePt { tapAt(d) }
        mark("waitFrom"); Thread.sleep(forTimeInterval: 3); mark("waitTo")
        openLibrary()
        caption("It's in your Library")
        pause(2.2)
        caption("Or from inside the app:", "＋ Import files… — zips work there too")
        pause(3.0)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Files · Share · Retro Player", seconds: 2.4)
    }
}

/// Retro 4 "Hear each channel": mute, solo and volume per channel (bass alone, drums down). Silent soundtrack.
final class ChannelsVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        guard let lk = demoAlbum(chip: "nsf") else { XCTFail("no NES demo album"); return }
        importQuietly([lk.zip])
        defer { writeTimeline("channels") }
        mark("start")
        card("Night Roll Retro Player", "Hear each channel", "Mute, solo and volume, one sound channel at a time", seconds: 2.6)
        openLibrary()
        caption("Open a game and play a track")
        guard let first = openGame(lk.album) else { XCTFail("no track"); return }
        startSilently(first, what: lk.album)
        caption("Each color on the roll is one sound channel", y: Band.top)
        pause(3.0)
        caption("Open the sheet, then Tracks")
        openTab("Tracks")
        caption("One row per channel", "M mutes · S solos · the slider is its volume")
        pause(2.6)
        let solos = web.switches.matching(NSPredicate(format: "label BEGINSWITH 'Solo '")).allElementsBoundByIndex.map { $0.label }
        let mutes = web.switches.matching(NSPredicate(format: "label BEGINSWITH 'Mute '")).allElementsBoundByIndex.map { $0.label }
        XCTAssertFalse(solos.isEmpty, "the channel rows")
        let bassName = solos.first { $0.localizedCaseInsensitiveContains("triangle") } ?? solos[min(2, solos.count - 1)]
        let bass = web.switches[bassName]
        caption("S: hear one channel alone", "Here the triangle — the bass")
        tap(bass, after: 0.6)
        closeSheet()
        caption("Only the bass plays now", y: Band.top)
        pause(3.0)
        openTab("Tracks")
        caption("Tap S again: everything's back")
        tap(web.switches[bassName], after: 0.8)
        let noiseName = (mutes.first { $0.localizedCaseInsensitiveContains("noise") } ?? mutes[mutes.count - 1]).replacingOccurrences(of: "Mute ", with: "")
        caption("The slider sets a channel's volume", "Here the drums, turned down")
        slide("Volume of " + noiseName, to: 0.2, lo: 0, hi: 1.5, seconds: 1.2)
        pause(1.2)
        caption("M mutes a channel completely")
        tap(web.switches["Mute " + noiseName], after: 1.0)
        caption("This is for listening only", "Your files never change")
        pause(2.6)
        closeSheet()
        captionOff()
        card("Night Roll Retro Player", "That's it", "Tracks: M mutes · S solos · slider sets the volume", seconds: 2.6)
    }
}

/// Retro 5 "Up next, shuffle and repeat".
final class UpNextVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        guard let lk = demoAlbum(chip: "nsf") else { XCTFail("no NES demo album"); return }
        importQuietly([lk.zip])
        defer { writeTimeline("up-next") }
        mark("start")
        card("Night Roll Retro Player", "Up next, shuffle and repeat", "The rest of the game follows on its own", seconds: 2.6)
        openLibrary()
        caption("Tap a game, then a track")
        guard let first = openGame(lk.album) else { XCTFail("no track"); return }
        playTrack(first, what: lk.album)
        caption("The rest of the game lines up after it", y: Band.top)
        pause(2.4)
        caption("See it in Up next")
        openTab("Up next")
        caption("These play next, in order", "Tap one to jump to it")
        pause(2.4)
        let second = web.buttons.matching(NSPredicate(format: "label BEGINSWITH '1. '")).firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 8), "the first Up next item")
        playTrack(second, what: "the jump")
        caption("It jumped", y: Band.top)
        pause(2.4)
        let shuffle = web.switches["Shuffle"].exists ? web.switches["Shuffle"] : web.buttons["Shuffle"]
        XCTAssertTrue(shuffle.waitForExistence(timeout: 8), "Shuffle")
        caption("Shuffle mixes up the order", y: Band.top)
        tap(shuffle, after: 0.8)
        openTab("Up next")
        caption("Up next is shuffled now")
        pause(2.6)
        closeSheet()
        let repeatB = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Repeat'")).firstMatch
        XCTAssertTrue(repeatB.waitForExistence(timeout: 8), "Repeat")
        caption("Repeat: the whole game starts over at the end", y: Band.top)
        pause(2.2)
        caption("Tap it: repeat just this song", y: Band.top)
        tap(repeatB, after: 1.6)
        caption("Again: stop at the end", y: Band.top)
        tap(repeatB, after: 1.6)
        caption("And once more: back to the whole game", y: Band.top)
        tap(repeatB, after: 1.4)
        music("pause")
        tap(playPause(), after: 0.6)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Up next · shuffle · repeat", seconds: 2.4)
    }
}

/// Retro 8 "Loops, fade and speed": loop count, fade, 50 % speed with pitch kept. Silent soundtrack.
final class LoopFadeSpeedVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        guard let lk = demoAlbum(chip: "nsf") else { XCTFail("no NES demo album"); return }
        importQuietly([lk.zip])
        defer { writeTimeline("loop-fade-speed") }
        mark("start")
        card("Night Roll Retro Player", "Loops, fade and speed", "How long a song plays, and how fast", seconds: 2.6)
        openLibrary()
        caption("Play a track")
        guard let first = openGame(lk.album) else { XCTFail("no track"); return }
        startSilently(first, what: lk.album)
        caption("Game music loops forever on the console", "The player decides when to move on", y: Band.top)
        pause(3.0)
        caption("Open Settings")
        openTab("Settings")
        caption("Loop count: how many times it loops", "then it fades into the next song")
        pause(1.6)
        let two = web.buttons["2"]
        XCTAssertTrue(two.waitForExistence(timeout: 8), "loop count 2")
        tap(two, after: 1.0)
        caption("∞ loops until you tap Next")
        pause(2.0)
        caption("Fade: seconds of fade-out at the end")
        slide("Fade-out seconds", to: 0.6, lo: 0, hi: 10, seconds: 1.0)
        pause(1.4)
        caption("Speed: 25 to 200 %", "The pitch stays the same")
        slide("Playback speed", to: (50.0 - 25.0) / 175.0, lo: 25, hi: 200, seconds: 1.2)
        pause(1.4)
        closeSheet()
        caption("Half speed, same notes", "Good for hearing a fast part", y: Band.top)
        pause(4.0)
        openTab("Settings")
        caption("Back to 100 %")
        slide("Playback speed", to: (100.0 - 25.0) / 175.0, lo: 25, hi: 200, seconds: 1.0)
        pause(1.2)
        closeSheet()
        captionOff()
        card("Night Roll Retro Player", "That's it", "Settings: loop count · fade · speed", seconds: 2.4)
    }
}

/// Retro 10 "Manage your Library": search, remove a game, import it again.
final class ManageLibraryVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        let albums = demo
        importQuietly(albums.map { $0.zip })
        guard let pt = albums.first(where: { $0.system.localizedCaseInsensitiveContains("game boy") }) ?? albums.last else { return }
        let word = pt.album.components(separatedBy: " ").last ?? pt.album
        defer { writeTimeline("manage-library") }
        mark("start")
        card("Night Roll Retro Player", "Manage your Library", "Search, remove, bring back", seconds: 2.4)
        openLibrary()
        caption("Your Library: every game on this device")
        pause(2.2)
        let search = web.searchFields.firstMatch.exists ? web.searchFields.firstMatch : web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Search the library'")).firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 8), "the search field")
        caption("Search finds games and tracks")
        tap(search, after: 0.4)
        search.typeText(word)
        pause(2.4)
        caption("Clear it to see everything again")
        search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: word.count))
        if app.keyboards.buttons["done"].exists { app.keyboards.buttons["done"].tap() }
        else if app.toolbars.buttons["Done"].exists { app.toolbars.buttons["Done"].tap() }
        pause(1.2)
        let remove = web.buttons["Remove " + pt.album + " from this device"]
        XCTAssertTrue(remove.waitForExistence(timeout: 8), "the remove button")
        caption("The × button removes a game from this device")
        tap(remove, after: 0.8)
        caption("Tap again to be sure")
        let again = web.buttons.matching(NSPredicate(format: "label == %@ OR label CONTAINS 'tap again'", "Remove " + pt.album + " from this device")).firstMatch
        tap(again, after: 1.2)
        caption("Gone — your files in Files are untouched")
        pause(2.4)
        caption("Want it back? Import it again")
        tap(importButton)
        pickFiles([pt.zip], pickCaption: ("Pick its zip", ""), captions: false)
        mark("importStart")
        let donePt = waitImportDone(600)
        mark("importEnd")
        caption("Tap Done")
        if let d = donePt { tapAt(d) }
        mark("waitFrom"); Thread.sleep(forTimeInterval: 3); mark("waitTo")
        openLibrary()
        caption("It's back")
        pause(2.4)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Search · × remove · import again", seconds: 2.4)
    }
}

/// Retro 12 "The Help tab": search Help and open a topic. (Asking a question needs Apple Intelligence, which the
/// simulator has not got: the video shows the search.)
final class HelpTabVideo: VideoCase {
    func testVideo() {
        launchPlayer()
        defer { writeTimeline("help-tab") }
        mark("start")
        card("Night Roll Retro Player", "The Help tab", "Answers without leaving the player", seconds: 2.4)
        caption("Help is the last tab")
        openTab("Help")
        caption("Every topic, right here")
        pause(2.4)
        let topic = web.buttons["Retro Player: importing files"]
        XCTAssertTrue(topic.waitForExistence(timeout: 8), "the import topic")
        caption("Tap a topic to read it")
        tap(topic, after: 1.0)
        caption("How to import, step by step")
        pause(3.2)
        app.swipeUp(velocity: .slow)
        pause(2.2)
        app.swipeDown(velocity: .fast)
        pause(0.6)
        let search = web.searchFields["Search Help"]
        XCTAssertTrue(search.waitForExistence(timeout: 8), "Search Help")
        caption("Or search it: type a word")
        tap(search, after: 0.4)
        search.typeText("fade")
        pause(1.0)
        // the keyboard's accessory bar has a check mark (Done); without it the keyboard hides the answer
        let done = app.buttons["Done"]
        if done.exists { tap(done, after: 0.6) }
        caption("Only the topics that mention it")
        pause(3.0)
        caption("With Apple Intelligence on, ask in your own words", "at the top of Help")
        pause(2.8)
        captionOff()
        card("Night Roll Retro Player", "That's it", "Help: search · tap a topic", seconds: 2.4)
    }
}
