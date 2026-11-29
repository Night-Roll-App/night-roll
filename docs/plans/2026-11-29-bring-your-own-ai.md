# Plan: bring your own AI

Planner: Fable, 2026-11-29. Status: plan only, no code. Awaiting review, then Josh.
Josh: "I want people to be able to talk to their own AI easily" and "figure everything out here because I want it to be very easy for them."

Ease is the first constraint. Every option below is scored by the number of things a user has to do between "has the app" and "talking to the AI".

## 0. The short version

1. **Zero steps already exists** in two store apps: Night Roll (iPad) and Fretworks answer app questions with Apple's on-device model. It cannot edit a song.
2. **Default path to build first: "Paste a key".** The user gets an API key from an AI company (Anthropic, OpenAI, Google, OpenRouter), pastes it once, done. No Mac, no install, works on iPhone, iPad and the web, at home and away. It is the path Anthropic's terms explicitly point developers to. The store apps already have the server, model and key fields; what is missing is a friendly sheet with provider buttons.
3. **Power path: "Use your Mac".** A small menu-bar app (Night Roll Bridge) that the user installs once. It finds their own Claude Code, LM Studio or Ollama, and the app pairs with it by tapping the Mac's name or scanning a QR code. No Tailscale at home. This is what lets a Claude subscriber use the plan they already pay for, and what makes local models easy.
4. **The bridge goes public as a new, clean repo** with fresh history, never by flipping the current private repo. Publishing is the last step and waits for Josh to say go.
5. **Nothing here needs Josh's money** beyond the Apple developer membership he already has (it signs the Mac app). A hosted relay would cost him money and break Anthropic's terms; it is rejected in section 3.

## 1. What the store builds show today

Facts from the code (file references in section 9).

| App (store build) | AI window | Settings for a server | What it can reach today | Notes |
|---|---|---|---|---|
| Night Roll, native iPad (`STORE`) | Yes | Yes: server, model, key (Keychain), Test | Apple on-device model for app questions; a typed https server for the song chat | No default server. Help is stripped of Mac, Tailscale and Claude Code wording and the build fails if any is left. No local-network or camera keys in Info.plist, no ATS exception: a plain `http://192.168…` address cannot work. |
| Night Roll, web and the Capacitor store app | Yes, full ✦ AI | Yes: address, key, model, in-browser model | Any OpenAI-compatible https address (LM Studio, Ollama, bridge); WebLLM in the browser | Store packaging rewrites "Mac / Tailscale / Claude Code" to "AI server". The web page is https, so an http LAN address is refused ("mixed content"); only `localhost` passes. The Capacitor shell has `NSAllowsLocalNetworking`. |
| Fretworks (`PRODUCTION`) | Yes | Yes: an "AI" section | On-device model when blank; a typed https server | No Worker tab, no `send_to_terminal`. Info-Prod.plist has no ATS exception, no camera key. |
| Tuner (`PRODUCTION`) | No (`chatOn = false`) | No (debug only) | Nothing | The site and privacy page say "Network: None". |
| Retro Player | No chat; the Ask button is hidden | No | On-device Help answers only (planned in 2026-11-29-retro-player-ai-help.md; shipped status unconfirmed) | Release check bans the words AI, Claude, Anthropic, OpenAI in the plist and binary. Site says "Network: None". |

Consequences:
- Bring-your-own-AI is a Night Roll (web, Capacitor, native iPad) and Fretworks feature. **Tuner and Retro Player stay out** (default; see Q7): adding a network AI would undo their "no network" promise and their store listings.
- A non-developer today has no way in: the on-device model cannot touch a song, and every other route needs an https server they must build themselves.
- Web Night Roll has 38 Ask actions; only `split_stems` needs the bridge. Everything a normal user wants from the AI (edit notes, drummer, bassist, annotations, open and export songs, help) works against any model that can call tools. So the model is the only missing piece.

## 2. Anthropic terms: what is allowed

Checked 2026-11-29 against Anthropic's pages (links in section 10). Quotes are from "Legal and compliance" for Claude Code.

What the pages say:
- "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication."
- "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow."
- The same section then says this does not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code".
- "Can customers offer Claude Code in their products?": running Claude Code in a product needs the Commercial Terms, the binary must be unmodified with no sign-in method removed, and each end user must authenticate with their own key or plan and be billed directly. The developer may not pay for, resell or intermediate usage.
- Naming: a product may say in plain text that it runs Claude Code, but may not use "Claude Code" or "Anthropic" in its own product or feature name or logo. The Agent SDK page repeats: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products."
- The support article "Use the Claude Agent SDK with your Claude plan" (dated 2026-10-30) says `claude -p` and Agent SDK use "still draw from your subscription limits" when signed in with a plan. The docs add that plan limits "assume ordinary, individual usage".

What that means for us:

| Path | Status | Why |
|---|---|---|
| User pastes their own API key; the app calls the provider directly | **Clearly allowed** | It is the path the terms name. Billed to the user. Josh never sees the key or the traffic. |
| User's own LM Studio / Ollama | **Not Anthropic's business** | No Anthropic service involved. |
| Helper on the user's own Mac runs the user's own, unmodified Claude Code, which the user installed and signed in to through Anthropic's own flow | **Reads as allowed, not confirmed** | It matches the "unmodified binary, own subscription" carve-out: we never show a Claude login, never hold a token, never proxy through a server of ours, and usage is billed to the user. But "route requests through plan credentials on behalf of their users" is broad enough that Anthropic could read a phone app driving `claude -p` as covered. One email to Anthropic settles it (Q1). |
| A "Sign in with Claude" button inside our apps, or the helper reading Claude Code's stored token and calling the API itself | **Forbidden** | Named outright. Never build this. |
| A relay Josh hosts that calls Claude for users | **Forbidden with a plan, and costs Josh money with an API key** | "May not pay for, resell, or intermediate Claude usage". |

Rules the build follows whatever Anthropic answers:
1. The API key path is the default the apps and the website teach.
2. The helper never bundles, modifies, installs silently, or signs in to Claude Code. It detects it and, if missing, opens Anthropic's own install and sign-in pages.
3. The helper only ever runs the `claude` program; it never reads its credential files.
4. Product name is "Night Roll Bridge". "Claude" appears only in plain sentences such as "works with Claude Code if you have it". The public repo is not called claude-bridge.
5. Until Anthropic answers Q1, the Claude Code option in the helper carries the line "for people who already use Claude Code" and is not advertised on store listings.

Not verified: Apple's review position on apps that take a user's API key (believed fine and common; check the current guideline before submitting), and whether OpenAI's and Google's terms add anything for pasted keys.

## 3. The options side by side

Steps are counted as things the user does, from "has the app".

| | A. On this device | B. Paste a key | C. Your Mac + Claude Code | D. Your Mac + LM Studio or Ollama | E. Type a server address (today) | F. Relay hosted by Josh |
|---|---|---|---|---|---|---|
| User steps | **0** | **3**: make an account with credit at the AI company, copy the key, paste it in the app | **3**: install Claude Code and sign in (0 if they have it), install Night Roll Bridge, tap the Mac's name in the app and type the 6-digit code (or scan the QR) | **4**: install LM Studio, download a model, install Night Roll Bridge, pair | 8 or more, in a terminal, plus Tailscale | 1 to 2 |
| Needs a Mac | No | No | Yes, switched on | Yes, switched on | Yes | No |
| Cost to the user | Free | Pay per use, roughly cents per chat; needs a card at the AI company | Nothing beyond the Claude plan they already have | Free | Free | Free |
| Cost to Josh | None | None | None (signing uses his existing Apple membership) | None | None | **Servers, AI bills, an account system, abuse handling** |
| Terms status | Fine | **Clearly allowed** | Reads as allowed; confirm (Q1) | Fine | Fine | **Not allowed** |
| Works away from home | Yes | **Yes** | Only with Tailscale (optional extra, 3 more steps) | Only with Tailscale | With Tailscale | Yes |
| iPhone / iPad native | iPad and Fretworks, on Apple Intelligence devices | **Yes** | Yes | Yes | https only | Yes |
| Web | In-browser model only (slow, large download) | **Yes** (if the provider allows browser calls; see P0) | Same computer only, or via Tailscale (browsers block http on the LAN) | Same | https only | Yes |
| Can edit songs | No | **Yes** | Yes | Depends on the model; small ones call tools badly | Depends | Yes |
| Privacy | Nothing leaves the device | Song context goes to the AI company the user chose | Same, through their own Mac | Nothing leaves the house | — | Everything passes through Josh |

**Recommendation**
- **Default: B, Paste a key.** Fewest steps that work everywhere, no install, no Mac, no terms doubt, nothing for Josh to run. Its one hard part is outside the app (making the account and adding credit), so the guide page carries screenshots of exactly that.
- **Fallback 1: C / D, Use your Mac**, for people who already pay for Claude or want everything local. More to build, and it is where the public bridge is needed.
- **Fallback 2: A, on this device**, already shipped; the Connect sheet says plainly what it can and cannot do.
- **Keep E** as "Other server" under Advanced for people who know what an address is.
- **Reject F.** It is the only option that needs Josh's money and accounts, and Anthropic forbids it for subscriptions.

A ChatGPT subscription cannot be used by any option (no equivalent of option C in this plan); those users take B with an OpenAI key. Windows and Linux users get B now and the bridge as a command-line program later (section 8, phase 6).

## 4. In the app: "Connect your AI"

One sheet, same words in Night Roll (web, Capacitor, native) and Fretworks. It opens from the AI window's first-run greeting and from Settings → AI. No native dialogs.

```
Connect your AI

  This device          Free. Answers questions about the app.      [In use]
                       Can't change your song.

  Paste a key          Works anywhere. You pay the AI company      [Set up]
                       for what you use (usually cents).

  Use your Mac         Uses Claude Code, LM Studio or Ollama        [Set up]
                       on a Mac in your home.

  Other server         Type an address.                             [Advanced]
```

**Paste a key** (2 screens):
1. Pick the company: Anthropic, OpenAI, Google, OpenRouter. Each row has "Get a key" (opens that company's key page in the browser) and "How much does it cost?".
2. Paste. The app fills in the address and a sensible model for that company, runs the existing Test, and says "Connected" or the plain-word reason. Key goes to the Keychain (native) or the existing local key slot (web). A "Remove key" button sits beside it.
The model list comes from the provider's own list at Test time; nothing is hard-coded per company beyond the address and a preferred-model pattern.

**Use your Mac** (2 screens):
1. "On your Mac, open nightroll.app/bridge and install Night Roll Bridge." Below it the app is already looking: Macs running the bridge on this Wi-Fi appear by name.
2. Tap the Mac. The Mac's menu-bar app shows a 6-digit code; type it. Or tap "Scan QR" and point the camera at the code the Mac shows. Either way the app stores a token for this device and runs Test.
After pairing, the model picker lists what that Mac offers ("Claude Code", the LM Studio and Ollama models).

What each platform needs:
- Native iPad and Fretworks: `NSLocalNetworkUsageDescription`, `NSBonjourServices` (`_nightroll-ai._tcp`), `NSAllowsLocalNetworking`, and `NSCameraUsageDescription` only if QR ships (the tap-and-code route needs no camera, so QR is second; Q5). iOS shows its "find devices on your local network" prompt once; the sheet says so before it appears.
- Capacitor store app: already allows local networking; discovery needs a small native plugin, or the user scans the QR. Requests to an http LAN address go through the native HTTP layer if the web view blocks them (to verify in phase 3).
- Web in a browser: Paste a key, or the bridge on the same computer (found automatically at `localhost`). A browser on another device cannot reach an http LAN address; the sheet says "use the app, or set up Tailscale" with a link, instead of failing silently.

**What the AI can do for these users**
- Everything the app's own tool list does: the 38 Ask actions on web, the native tool set on iPad and Fretworks. The tools run inside the app on the user's own songs; the AI only decides what to call. Undo covers every edit.
- Not offered, and not in the public bridge at all: the Worker tab, Front Desk, relay to a coding session, permission cards, deploys and installs, backups route, push notifications, the "one AI" registration. Those stay Josh's.
- Stem splitting stays a later optional add-on of the Mac helper (it needs a large Python install).
- Chords, keys and meters: other users run Normal mode, so the existing Normal-mode labelling applies. Nothing from this feature changes Learning mode or Josh's own devices.

**Help and website**
- help/help.html: a "Connect your AI" entry in the AI tab section, then `node tools/build_help.mjs`. Drift keyword "Connect your AI". An Ask action `connect_ai` that opens the sheet (rule 5), then `build_ask_help.mjs`.
- Native help (night-roll-ipad HELP.md, Fretworks help): the same entry in store wording.
- night-roll-site: rewrite `guides/ai-setup` into three short pages: "Paste a key" (with screenshots of making the account and key at each company), "Use your Mac" (download button, pairing pictures), "Away from home" (Tailscale, optional). New page `/bridge` with the download and what the Mac app does and does not do. The developer-level steps move to the public repo's README.
- Privacy page: add the sentence that with a pasted key, questions and song context go from the device straight to the company the user chose, and that with the Mac bridge they go to the user's own Mac. Josh receives nothing in either case, so "Data Not Collected" stays (confirm against Apple's definitions when submitting).
- Store listings and review notes: one line each, in store wording ("connect your own AI service"), plus a review note explaining how to test with the on-device model so reviewers need no key.

## 5. The Mac helper: Night Roll Bridge

**Form: a small signed and notarized menu-bar app, downloaded as a .dmg from the website.** Compared:

| Form | User experience | Verdict |
|---|---|---|
| One-line terminal installer | Paste a command into Terminal; needs Node | Fine for developers and for our own testing; not "very easy" |
| Homebrew tap | Needs Homebrew, still Terminal | Add later as a cask that installs the same app |
| Menu-bar app (.dmg) | Download, drag, open | **Pick.** No Terminal at all. |
| Mac App Store | One tap | Not possible: a sandboxed app may not start Claude Code |

Inside, the app carries the Node bridge core as a single bundled program (no Node install for the user) and starts it at login. A rewrite of the core in Swift is not needed for version 1.

First run, one window:
```
Night Roll Bridge
  ✓ Claude Code found, signed in            (or: Not found — [Get Claude Code]  [I'll use something else])
  ✓ LM Studio running, 2 models             (or: Not running)
  – Ollama not installed
  Devices on your Wi-Fi may connect after you approve each one.   [On]
  Waiting for a device…   [Show QR code]
```
Menu afterwards: status dot, paired devices with Remove, Pair a new device, Start at login, Away from home (Tailscale), Quit.
"Get Claude Code" opens Anthropic's own install page; sign-in happens in Anthropic's own flow. The helper only checks `claude --version` and one tiny test run.

Optional third brain inside the helper: an API key stored in the Mac's Keychain, so a whole household pairs devices to one key. Low priority; phase 6.

**Pairing and security**
- Listens on the home network only after the user turns it on (the first-run switch). Never opens a port on the router, never uses UPnP. Tailscale stays the only away-from-home route, and it is optional.
- Announces itself with Bonjour as `_nightroll-ai._tcp` with the Mac's name. No secrets in the announcement.
- Pairing: the device asks to pair; the Mac shows a 6-digit code for 2 minutes (5 wrong tries cancels it); the right code returns a long random token for that one device. The QR code carries the address plus a one-time code, so scanning skips the typing.
- Every request needs a device token. Today's bridge has no token by default and answers any web page on the same machine (CORS is `*`); both change: token always required, CORS limited to the Night Roll origins and the app schemes.
- Tokens are per device, listed in the menu, removable one by one. Stored in the Keychain on both ends.
- Claude Code is started with no file tools and an empty working folder inside the helper's own Application Support folder, with the user's MCP servers, hooks and slash commands off (as today). It cannot read the user's disk. Pictures the user attaches are the one exception, in a folder the helper owns.
- Traffic on the home network: version 1 uses plain http with the device token (Apple's local-networking allowance covers it). Before the public announcement, add an encrypted channel with the Mac's certificate fingerprint carried by the pairing step (Q4).
- Limits: one running answer per device, request size cap, jobs pruned after a day.

## 6. Open-sourcing the bridge

**Never flip the current repo public.** Its 149 commits carry Josh's personal email as author on every commit, and the history holds his tailnet host name (6 commits), his Mac's Tailscale address, and his home paths. Publish a **new repo with fresh history**.

Name: `Night-Roll-App/night-roll-bridge`.

What goes where:

| Public: night-roll-bridge (the core) | Private: stays in claude-bridge (Josh's ops layer) |
|---|---|
| `/health`, `/v1/models`, `/v1/chat/completions`, `/v1/jobs`, `/v1/sessions` (+compact), `/v1/shot`, a slim `/v1/status` | `/v1/terminal*`, `/v1/desk`, `/v1/inbox`, `/v1/ai-session*`, `/v1/asks*`, `/v1/grants`, `/v1/app-state`, `/v1/deploy`, `/v1/backup*`, `/v1/takes*`, `/v1/apns/register`, the shapes mount |
| Running the user's `claude`, LM Studio and Ollama upstreams | Router, quick answers, RELAY, ticks, Front Desk, the decision listener and `tailscale whois` approver check |
| New: pairing, Bonjour, device tokens, the menu-bar app | `tools/term-watch.sh`, `tools/bridge-hook.mjs`, the `--say/--done/--status/--forward/--to-chat/--deploy-in` commands, `bridge/apns.mjs` |
| Generic launch-agent installer, README for developers | All of `docs/` (plans, architecture, one-ai), the hook fixtures |
| `web/` client modules that the web app already ships publicly | `swift/` BridgeChat for now (apps ship it compiled; it carries owner wording; publish later if wanted) |
| Stems: later, as an optional add-on | |

How the split is built: the core exposes a route table and a small plug-in hook (`profile.routes`, `profile.onStatus`, `profile.sys`). Josh's private repo becomes "core + ops plug-in" and vendors a pinned core exactly as the apps vendor `vendor/ai/` today. The existing test suite must stay green on core + ops before Josh's own bridge switches over, and his bridge soaks on it for a few days before anything is published.

**Audit list before publishing** (each item is a check a builder runs and Josh can read):
1. Tailscale: no real `100.x` address of the Mac or iPad, no real tailnet id or `.ts.net` name, no device name (the exact strings go in the private word list, not in this file). Known places today: `bridge/server.mjs:139`, `README.md:220`, `tests/hooks.test.mjs:112,117`, `tests/asks.test.mjs:247`, `docs/plans/2026-10-20-one-ai-v2.md`.
2. Paths: no absolute home-folder paths, no `~/work/night-roll/...` defaults (today in `tools/bridge-hook.mjs:27`, `server.mjs:741`, the daw profile's shapes default).
3. Email and phone: no personal email anywhere (today in one plan doc and in every commit's author field; also inside ignored build folders, which must not be copied). No phone number was found; check again.
4. Apple: no team id, bundle id, device id, APNs key id or `.p8`. None found today (tests use fakes); APNs code does not move to the public repo at all.
5. Tokens: no bearer strings beyond obvious test dummies; no `sk-`, `ghp_`, private-key blocks. None found today.
6. Names: no "Josh" in code, prompts, comments, test fixtures or runtime strings (today 10 lines in `bridge/`, 13 in `tools/`, 39 in `tests/`, e.g. `server.mjs:1274` "Josh allowed this on the iPad"). No `com.nightroll.bridge` label as a default, no `.night-roll-bridge` state folder name baked in, no worker list `night-roll, guitar, tuner`, no private repo names (`ROUTE_REPOS`).
7. His music: no `albums/compositions/...` paths in tests (today `tests/bridge.test.mjs:574-616`); no game-transcription paths (`albums/snes/...`, same file 1093-1143). The LICENSE header's paragraph about albums is dropped.
8. Files: copy by an explicit allow-list of paths, never the folder; so `.omc/`, `swift/.build/`, logs and state can not come along.
9. History and identity: one fresh first commit, authored with a GitHub no-reply address; no branches or tags from the old repo.
10. Machine checks kept in the public repo's CI: a secret scanner plus a pattern list (generic patterns for items 1 to 7: any `100.64.0.0/10` address outside the test dummies, any `.ts.net` name, any `/Users/` path, any email outside `example.*`) that fails the build on any hit, and an extension of the existing `tests/lint.test.mjs` vocabulary rule.
11. A second reader (a fresh reviewer session given only the new repo) hunts for anything personal.

**License recommendation: Apache-2.0 for the new public repo only.**
- The current license is PolyForm Noncommercial. That is "source available", not open source: Homebrew's main list and many users will not treat it as open, and the word "open source" on the website would be wrong.
- The bridge core is a small relay. Its value to users is that they can read it and trust it with their own AI login; it is not the product. The apps, the songs and the private ops layer keep their current terms.
- Apache-2.0 over MIT for its explicit patent and trademark language (the Night Roll name and icon stay Josh's).
- Alternative if Josh wants to forbid others selling it: keep PolyForm Noncommercial and say "source available" (Q2).

**Irreversible in practice.** Once public, copies, forks and web archives exist within hours; deleting the repo does not pull them back. So:
- The new repo is created **private**, filled, audited, and reviewed there.
- Josh gets the file list, the audit results and the license in plain words.
- **Nothing is made public until Josh says go.** That is the plan's last step (section 8, phase 5) and no builder flips visibility on their own.

## 7. Things that need Josh's money or accounts

| Item | Needed for | Cost |
|---|---|---|
| Apple Developer ID certificate + notarization | Signing the Mac menu-bar app | Included in the membership he already pays for; he may need to create the certificate once in his account |
| An email to Anthropic (their contact-sales form) | Confirming option C | Free; sent in his name |
| An API key with a few dollars at Anthropic, OpenAI, Google | Testing phase 0 and 1 | A few dollars, one time; he may already have one |
| GitHub: a new public repo in the Night-Roll-App org | Phase 5 | Free |
| Auto-update feed for the Mac app | Phase 4 | Free (hosted on the site or GitHub Releases) |
| Hosted relay | Rejected | Would be ongoing server and AI bills |

No domain, server, database or account system is needed by any phase.

## 8. Build order

Each phase ships on its own. Days are builder days, rough.

**Phase 0 — find out what already works (half a day, ships nothing)**
With a real key, in a debug build and in the browser: does today's server + key + model form work against Anthropic's OpenAI-compatible address, OpenAI, Google's, and OpenRouter, including streaming and tool calls? Do those providers accept calls straight from a browser page? Output: a small table. It decides how much of phase 1 is only presets.
Risk: tool calls through a compatibility layer may be weaker than the native API; then phase 1 adds a native Anthropic adapter (about 2 extra days per code base: web and Swift).

**Phase 1 — Paste a key (3 to 5 days; up to 9 with native adapters)**
The Connect sheet with "This device", "Paste a key", "Other server"; provider presets; key in the Keychain; Remove key; plain-word errors (wrong key, no credit, model refused). Night Roll web + Capacitor, native iPad, Fretworks. Help entries, Ask action, the "Paste a key" website guide, privacy sentence, review notes. Tests: vm suite for presets and wording; Swift tests with a fake provider; a real-device check by Josh with his key.
This alone answers Josh's sentence for anyone willing to get a key.

**Phase 2 — split the bridge, in private (4 to 6 days)**
Core and ops plug-in inside the private repo; token always required; CORS narrowed; Claude started with no file tools in an empty folder; owner strings out of the core; the audit word list as a test. Josh's own bridge moves to core + ops and soaks.
Risk: this is the server Josh uses all day. Mitigation: existing tests stay green, old entry point kept for one-command rollback, switch only after a quiet day.

**Phase 3 — pairing on the home network (5 to 7 days)**
Bridge: LAN switch, Bonjour, pairing code, device tokens, QR payload, command-line form for testing (`node bridge --lan`). Apps: "Use your Mac" screens, discovery, code entry, QR scan, the Info.plist keys, the web "same computer" auto-find. Ships to Josh and testers who can run a terminal command; proves the flow before the Mac app exists.
Risk: iOS local-network prompt declined (the sheet explains and links to Settings); guest or mesh Wi-Fi that blocks device-to-device traffic (fall back to typing the address, say so plainly); Capacitor web view blocking http (use the native HTTP layer).

**Phase 4 — the Mac app (5 to 8 days)**
Menu-bar app, bundled core, first-run checklist, devices list, start at login, signed + notarized .dmg, update check. The `/bridge` website page and the "Use your Mac" guide.
Needs: Josh's Developer ID certificate. Gate: Anthropic's answer to Q1 decides whether the Claude Code row is advertised or stays "for people who already use Claude Code".

**Phase 5 — publish (1 to 2 days of work, then wait)**
New private repo from the allow-list, fresh history, Apache-2.0, README, CI checks, second-reader audit. Report to Josh: file list, audit results, license, the "cannot be undone" note.
**Stop. Josh says go.** Only then: flip the repo public, link it from the site, switch the Mac app's "source" link on.

**Phase 6 — later, each optional**
Away from home in one button (the Mac app detects Tailscale and runs the serve command; the app stores both home and away addresses). Encrypted LAN channel if not done in phase 3. Homebrew cask. Household API key in the helper. Stems add-on. Windows and Linux command-line build. BridgeChat source published.

Order rationale: phase 1 gives the easiest path to every user with no dependency on anything else; phases 2 to 5 are one chain and can start in parallel with phase 1 since they touch different files.

Total: roughly 4 weeks of builder time for everything through phase 5; one week for phase 0 + 1.

**Risks across the plan**
- Anthropic says no to option C: the helper still serves LM Studio and Ollama, and gains the household API key earlier. Phase 1 is untouched.
- Anthropic changes subscription rules again (they changed several times in 2026): same fallback; the apps never depend on C.
- Users lose money to a leaked key: keys live in the Keychain, never in song files, exports, screenshots, logs or usage counters; the guide tells users to set a spending limit at the provider.
- Small local models call tools badly and can damage a song: every AI edit is one undo; the model picker marks models that failed the tool test.
- App Review asks about AI content or the key field: review notes explain; on-device mode lets the reviewer test with no key.
- Support load: every failure state in the sheet names the cause and the next tap; the guide pages mirror those exact words.

## 9. Where the facts came from

- Native iPad: `night-roll-ipad/project.yml:97-136`, `Sources/Edition.swift:6`, `Sources/AI/NativeChatHost.swift:5-21,150-170`, `Sources/AI/SongChatHost.swift:32`, `SettingsViews.swift:34-38,121-131,191-199`, `Info.plist`.
- Fretworks: `night-roll-guitar/App/project.yml:25-26,168-198`, `Sources/AI/GuitarChatHost.swift:13-52,248`, `SettingsView.swift:181-196`, `Info-Prod.plist`.
- Tuner: `night-roll-tuner/App/ContentView.swift:17-23,58`, `SettingsView.swift:68-71`, `project.yml:62-100`.
- Web: `src/edition.js`, `tools/package.mjs:12-48,235-252`, `src/ask/actions.js:94` (38 actions), `src/ask/bridge.js:209,530-551`, `src/ask/backend.js:41-56`, `src/platform/storage.js:199,232`, `vendor/ai/web/backends.js:136-170`, `docs/HELP.md:509-510`.
- Capacitor shell: `night-roll-app/ios/App/App/Info.plist:54-66`.
- Bridge: `claude-bridge/bridge/server.mjs` (routes 1119-1567, options 361-385, claude start 939-945, upstreams 414 and 497-514, profile 230-238), `LICENSE`, `README.md`.
- Site: `night-roll-site/guides/ai-setup`, `privacy/index.html` (about lines 69-107).
- Unconfirmed: whether the Retro Player on-device Help has shipped; whether the Capacitor web view blocks http LAN requests; provider browser-call rules (phase 0); Apple's review stance on pasted keys.

## 10. Sources for the terms finding

- Claude Code, Legal and compliance: https://code.claude.com/docs/en/legal-and-compliance
- Agent SDK overview (authentication note, branding): https://code.claude.com/docs/en/agent-sdk/overview
- Support, "Use the Claude Agent SDK with your Claude plan": https://support.claude.com/en/articles/15036540-use-the-clau
- Background reporting on the 2026 changes: https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access , https://thenewstack.io/anthropic-agent-sdk-confusion/

## QUESTIONS for Josh (each with the default a builder uses)

- **Q1. Ask Anthropic about option C?** Example: "Night Roll Bridge runs on the user's own Mac and starts the user's own Claude Code, which they installed and signed in to themselves; my iPad app sends it questions. Is that within the terms?" Default: yes, send it during phase 1; meanwhile build C but label it "for people who already use Claude Code" and keep it off store listings.
- **Q2. License for the public bridge.** Apache-2.0 (anyone may use it, even commercially; real open source) or keep PolyForm Noncommercial (others may not sell it; must be called "source available"). Default: Apache-2.0, bridge core only; apps unchanged.
- **Q3. Which path the sheet leads with.** Default: "Paste a key" is listed first after "This device" and is what the website teaches; "Use your Mac" second.
- **Q4. Plain http on the home network in the first pairing build?** Example: someone else on the same Wi-Fi with sniffing tools could read a chat or copy a device token. Default: yes for the tester build (phase 3), encrypted before the Mac app is announced publicly (end of phase 4).
- **Q5. Pairing gesture.** Tap the Mac's name and type a 6-digit code (no camera permission), or scan a QR code (one camera prompt). Default: build tap-and-code first, QR second in the same phase.
- **Q6. Which AI companies get a button.** Default: Anthropic, OpenAI, Google, OpenRouter, in that order, plus "Other server".
- **Q7. Tuner and Retro Player.** Default: left out; both keep "no network" and no AI chat.
- **Q8. Names.** Mac app and repo "Night Roll Bridge" / `night-roll-bridge`; the sheet is titled "Connect your AI". Default: those; say if other wording is wanted (two alternatives for the sheet: "Set up AI", "Your AI").
- **Q9. Does the helper offer to open Anthropic's install page for Claude Code?** Default: yes, a button that opens Anthropic's page; the helper never installs or signs in itself.
- **Q10. Publish.** Default: **no**. The new repo stays private until Josh says go after reading the phase 5 report.
