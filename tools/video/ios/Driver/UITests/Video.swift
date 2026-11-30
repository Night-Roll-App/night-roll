import XCTest

/// What every how-to video test shares: the timeline finish-ios.mjs turns into captions, finger dots and cuts, and
/// human-paced taps and drags on the installed app. Times are wall-clock seconds — the simulator shares the Mac's
/// clock, so they line up with `simctl io recordVideo`'s start time. Coordinates are screen points (portrait).
/// A test writes its timeline to $VIDEO_OUT/timeline-ios.json (run.mjs passes TEST_RUNNER_VIDEO_OUT) and also prints
/// it as one `VIDEO_TIMELINE <json>` line, which run.mjs reads from xcodebuild's output if the file is not there.
class VideoCase: XCTestCase {
    var events: [[String: Any]] = []
    var app: XCUIApplication!
    var outDir: String { ProcessInfo.processInfo.environment["VIDEO_OUT"] ?? NSTemporaryDirectory() }

    override func setUp() { continueAfterFailure = false }
    override func tearDown() { if app != nil, (testRun?.failureCount ?? 0) > 0 { dump("fail") } } // what the screen showed

    func add(_ type: String, _ fields: [String: Any] = [:]) {
        var e = fields
        e["type"] = type
        e["t"] = Date().timeIntervalSince1970
        events.append(e)
    }
    func mark(_ name: String) { add("mark", ["name": name]) }
    /// What the soundtrack does here — the ONLY places its position changes (finish-ios.mjs). The probe also reports
    /// jumps nobody sees on screen (the player re-seeking itself, a stream restart); those are ignored (Josh, 2026-11-30:
    /// "skipping around… even in the background when other screens are showing").
    ///   start  a track was tapped: the next steady run is a new song, from its start
    ///   seek   a seek the video shows (scrub drag, ruler tap, back button): the last steady run starting within `window` s
    ///   pause  the song stops (the run playing now ends)
    ///   loop   ▶ on an armed loop: [a, b) song seconds, repeated seamlessly until the next seek
    ///   fade   leaving the player while it plays: a 0.3 s fade-out, then silence until the next start
    func music(_ what: String, _ fields: [String: Any] = [:]) { var d = fields; d["do"] = what; add("music", d) }
    /// A deliberate pause. Recorded as a "hold": finish-ios.mjs keeps the holds and cuts the rest of any quiet gap
    /// (XCUITest spends seconds finding elements and waiting for the app to idle — none of that is worth watching).
    func pause(_ s: Double) { add("hold", ["s": s]); Thread.sleep(forTimeInterval: s) }

    /// A caption (burned in by finish-ios.mjs) until the next one or captionOff. sub: a smaller second line. y: the
    /// caption's centre as a share of the finished frame's height (nil = the video's captionY in videos.mjs) —
    /// `Band.top` sits over the roll's title bar, so it covers no notes while a song plays.
    func caption(_ text: String, _ sub: String = "", y: Double? = nil) {
        var f: [String: Any] = ["text": text, "sub": sub]
        if let y { f["y"] = y }
        add("caption", f)
    }
    /// top: over the roll's title bar; low: the roll's bottom rows, above the progress line (for steps on the ruler)
    enum Band { static let top = 0.055; static let low = 0.8 }
    func captionOff() { add("captionOff") }
    /// A title card over the whole frame for `seconds` (drawn in post, so the app is idle underneath).
    func card(_ kicker: String, _ title: String, _ sub: String, seconds: Double) {
        add("card", ["kicker": kicker, "title": title, "sub": sub, "seconds": seconds])
        pause(seconds)
    }

    /// A full-frame explainer panel (drawn in post): a title, then rows that appear one after another, `every` seconds
    /// apart. Each row: [head, files (one per line), note]; the last row may be a plain sentence (head only).
    func panel(_ kicker: String, _ title: String, rows: [[String]], every: Double, tail: Double) {
        add("panel", ["kicker": kicker, "title": title, "rows": rows, "every": every, "seconds": every * Double(rows.count) + tail])
        pause(every * Double(rows.count) + tail)
    }

    func center(_ e: XCUIElement) -> CGPoint { let f = e.frame; return CGPoint(x: f.midX, y: f.midY) }
    func at(_ p: CGPoint) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y)) }

    /// A finger tap: the dot lands, a ripple with the real tap, the dot lifts. The ripple is timed from the END of
    /// XCUITest's tap call (the call first waits for the app to idle, so its start is not when the finger touched).
    /// Waits until the element can be hit and has stopped moving (a sheet sliding in moves its rows: a point taken
    /// mid-slide puts the finger dot on the wrong row and the tap can miss, 2026-11-30).
    func settle(_ e: XCUIElement, timeout: Double = 5) {
        var last = CGRect.null, still = 0
        _ = waitUntil(timeout, poll: 0.12) {
            // isHittable FAILS the test (not false) on an element with no frame (a stale index-bound one, 2026-11-30)
            guard e.exists, !e.frame.isInfinite, !e.frame.isEmpty, e.isHittable else { still = 0; return false }
            let f = e.frame
            still = f == last ? still + 1 : 0
            last = f
            return still >= 2
        }
    }
    /// A stretch to cut out of the finished video, finger dots and all (a tap the app swallowed, before its retry).
    func dropFrom() { mark("dropFrom") }
    func dropTo() { mark("dropTo") }

    @discardableResult
    func tap(_ e: XCUIElement, before: Double = 0.45, after: Double = 0.6, atTouch: (() -> Void)? = nil) -> CGPoint {
        settle(e)
        let p = center(e)
        tapAt(p, before: before, after: after, frame: e.frame, atTouch: atTouch)
        return p
    }
    /// A Files picker item: the cell spans icon + name + date + size, so its centre is the icon's bottom edge — the
    /// finger goes on the icon (the cell's square top part) instead.
    func tapIcon(_ e: XCUIElement, before: Double = 0.45, after: Double = 0.6) {
        settle(e)
        let f = e.frame
        tapAt(CGPoint(x: f.midX, y: f.minY + min(f.width, f.height) * 0.4), before: before, after: after, frame: f)
    }
    func tapAt(_ p: CGPoint, before: Double = 0.45, after: Double = 0.6, frame: CGRect? = nil, atTouch: (() -> Void)? = nil) {
        var d: [String: Any] = ["x": p.x, "y": p.y]
        if let f = frame { d["frame"] = [f.minX, f.minY, f.width, f.height] } // the element, for verify-taps.mjs
        add("dot", d)
        pause(before)
        atTouch?() // e.g. a cut that must start at the touch itself, before the next screen shows
        at(p).tap()
        add("tap", ["x": p.x, "y": p.y])
        pause(0.25)
        add("lift")
        pause(after)
    }
    /// A finger drag: press, hold, move at a steady speed, hold, lift. Timed from the call's end, like tap.
    func drag(_ from: CGPoint, _ to: CGPoint, seconds: Double, hold: Double = 0.4) {
        add("dot", ["x": from.x, "y": from.y])
        pause(0.6)
        let dist = hypot(to.x - from.x, to.y - from.y)
        at(from).press(forDuration: hold, thenDragTo: at(to), withVelocity: XCUIGestureVelocity(rawValue: dist / seconds), thenHoldForDuration: hold)
        add("drag", ["x0": from.x, "y0": from.y, "x1": to.x, "y1": to.y, "seconds": seconds, "hold": hold])
        add("lift")
    }

    func waitUntil(_ timeout: Double, poll: Double = 0.2, _ cond: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end { if cond() { return true }; Thread.sleep(forTimeInterval: poll) } // polling is not a hold
        return cond()
    }

    /// The page's probe (video-hook.js): {now: {key, on, sec, len}, runs: [...]}.
    func state() -> [String: Any] {
        let e = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'vidstate '")).firstMatch
        guard e.exists else { return [:] }
        let json = String(e.label.dropFirst("vidstate ".count))
        return (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any] ?? [:]
    }
    func now() -> [String: Any] { state()["now"] as? [String: Any] ?? [:] }
    /// The centre of the page's visible button with exactly this text, from the probe (for what the AX tree misses).
    func pageButton(_ text: String) -> CGPoint? {
        guard let r = (state()["buttons"] as? [String: Any])?[text] as? [Double], r.count == 4 else { return nil }
        return CGPoint(x: r[0] + r[2] / 2, y: r[1] + r[3] / 2)
    }

    /// For finding the way around a screen while a video is written: the element tree + a screenshot in VIDEO_OUT.
    func dump(_ name: String) {
        try? app.debugDescription.write(toFile: outDir + "/dump-" + name + ".txt", atomically: true, encoding: .utf8)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: outDir + "/dump-" + name + ".png"))
    }

    func writeTimeline(_ name: String, meta: [String: Any] = [:]) {
        mark("end")
        var probe: [Any] = []
        if app != nil { probe = state()["runs"] as? [Any] ?? [] }
        let doc: [String: Any] = ["name": name, "meta": meta, "scale": UIScreen.main.scale, "events": events, "probe": probe]
        guard let data = try? JSONSerialization.data(withJSONObject: doc, options: [.sortedKeys]) else { return }
        try? data.write(to: URL(fileURLWithPath: outDir + "/timeline-ios.json"))
        print("VIDEO_TIMELINE " + (String(data: data, encoding: .utf8) ?? "{}"))
    }
}
