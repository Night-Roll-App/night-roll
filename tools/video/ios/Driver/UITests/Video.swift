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
    /// A deliberate pause. Recorded as a "hold": finish-ios.mjs keeps the holds and cuts the rest of any quiet gap
    /// (XCUITest spends seconds finding elements and waiting for the app to idle — none of that is worth watching).
    func pause(_ s: Double) { add("hold", ["s": s]); Thread.sleep(forTimeInterval: s) }

    /// A caption (burned in by finish-ios.mjs) until the next one or captionOff. sub: a smaller second line.
    func caption(_ text: String, _ sub: String = "") { add("caption", ["text": text, "sub": sub]) }
    func captionOff() { add("captionOff") }
    /// A title card over the whole frame for `seconds` (drawn in post, so the app is idle underneath).
    func card(_ kicker: String, _ title: String, _ sub: String, seconds: Double) {
        add("card", ["kicker": kicker, "title": title, "sub": sub, "seconds": seconds])
        pause(seconds)
    }

    func center(_ e: XCUIElement) -> CGPoint { let f = e.frame; return CGPoint(x: f.midX, y: f.midY) }
    func at(_ p: CGPoint) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y)) }

    /// A finger tap: the dot lands, a ripple with the real tap, the dot lifts. The ripple is timed from the END of
    /// XCUITest's tap call (the call first waits for the app to idle, so its start is not when the finger touched).
    @discardableResult
    func tap(_ e: XCUIElement, before: Double = 0.45, after: Double = 0.6) -> CGPoint {
        let p = center(e)
        tapAt(p, before: before, after: after)
        return p
    }
    func tapAt(_ p: CGPoint, before: Double = 0.45, after: Double = 0.6) {
        add("dot", ["x": p.x, "y": p.y])
        pause(before)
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
