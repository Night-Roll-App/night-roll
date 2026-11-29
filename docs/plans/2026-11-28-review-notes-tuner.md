# Night Roll Tuner — App Review notes (reply to Guideline 2.1 "Information Needed", 2026-11-29)

Paste everything between the rules into App Store Connect → Night Roll Tuner → App Review Information → Notes (and reply to the rejection message with the same text). Final; the video is live.

Video page: https://nightrollapp.com/review/tuner/ — direct file: https://nightrollapp.com/review/tuner/tuner-demo.mp4 (about 3 MB, 81 s, 2752×2064, from the Home Screen). Source file: night-roll-tuner/tmp/review/WCCC2921.MP4.

---

Thank you for the review. Information requested for Guideline 2.1:

1. Screen recording on a physical iPad, starting from launch (Home Screen, open the app, tune three notes with the needle and strobe displays, history graph, headstock styles): https://nightrollapp.com/review/tuner/ (direct MP4: https://nightrollapp.com/review/tuner/tuner-demo.mp4)

2. Purpose and audience: Night Roll Tuner is a chromatic instrument tuner for guitarists, bassists and other musicians. It listens through the device's microphone (or a connected audio interface or cable), shows the detected note, the frequency and how many cents sharp or flat it is, and tells you when the note is in tune. It has standard and alternate tunings for guitar (including 7- and 8-string), 4- and 5-string bass and your own tunings, a capo, and a needle or strobe display. It solves the everyday problem of getting an instrument in tune quickly and accurately.

3. How to use it: Open the app and allow microphone access when asked. Play one string at a time. The big note name, the needle and the cents readout show what the tuner hears; the needle turns green within 2 cents and the tuner says "In tune". The headstock shows one peg per string and lights the string you are playing. Tap a peg to lock the needle to that string and to hear its target note. "Tuning" in the header chooses a tuning; "Capo" and "Headstock" sit under the headstock; "Needle | Strobe" and "History" are under the readout; the gear opens Settings (input, sensitivity, reference pitch). No login, no setup and no sample files are needed. Any instrument, or humming into the microphone, works; a USB audio interface or a cable also works.

4. External services: None. Pitch detection runs entirely on the device. The microphone is the only input; audio is analysed live and is not recorded or sent anywhere. The app makes no network requests for its features and uses no third-party analytics, authentication, payment or AI services. The App Store build has no AI feature. The app is free, with no in-app purchases and no ads.

5. Regional differences: None. The app works the same in every region where it is offered.

6. Regulated industry and third-party material: Not applicable. The app is not in a regulated industry and contains no third-party content; all artwork, sounds and code are our own.

---

Checked against the Tuner repo HELP.md/README (2026-11-29): the "✦ AI" button and AI-bridge address are dev-only (`<!--dev-->` blocks) and not mentioned above; tunings list, capo, headstock, needle/strobe, history, 2-cent green zone, input and reference-pitch settings match HELP.md. Price is deliberately not stated (not confirmed in the repo).
