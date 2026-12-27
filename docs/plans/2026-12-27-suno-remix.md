# Remix with Suno

**Summary**
- File → Remix with Suno… sends the open song's full mix to the person's own Suno account and brings it back in another style.
- Suno's official MCP server does it, with the normal Suno sign-in and the plan's own credits. No unofficial API.
- A helper on the person's computer signs in and does the waiting. The page never sees the sign-in.
- Not proved yet: a run against the real Suno. No sign-in was made and no credit was spent while this was built.

## What is known, and from where (read 2026-12-27)

| Fact | Source |
|---|---|
| Suno runs an MCP server at `https://api.suno.com/mcp`: normal sign-in, no key, the plan's credits; audio upload, covers | suno.com/mcp |
| It works on every plan, and "other supported MCP clients" may use it | help.suno.com, "What is Suno MCP?" (Nov 18) |
| Tool names and input arguments | the input schemas recorded Dec 17 in github.com/hndrr/suno-mcp-rest-bridge |
| Upload = make a session, PUT the file to a signed address, complete; wait for `complete` before a cover | the same project's README |
| A cover without lyrics is instrumental; closeness (`audio_influence`) needs a plan feature | the same README |
| `audio-download` may answer `requires_credit`; monthly downloads depend on the plan | the same README; Suno's terms |
| Sign-in server `studio-api-prod.suno.com/api/v2/external/oauth`, with registration on the spot; its scopes | github.com/solorion-dev/quantum issue 405 |
| Suno refused one app's own-path callback; loopback works for local tools | github.com/jschm42/taleweaver PR 163; the bridge above signs in through one |

The bridge project has no licence, so it was read for facts and none of its code is here.

**Guessed until the first real run**: the field names in Suno's answers (session id, clip id, file address), whether a
WAV of any length is taken, and how many versions come back. A miss names the fields that did come, never their values.

## Why a helper

- Suno's sign-in returns to an address registered beforehand. Loopback is the kind known to work; a web page's is not.
- Whether Suno's server lets a web page call it (CORS) is not documented and could not be tried from the build machine.
- A remix takes minutes. The helper goes on when the page closes and picks a remix up again after a restart.

If the first real run shows that a page may call Suno itself, the helper can go: `tools/suno/client.mjs` uses only fetch,
apart from the file it keeps and node:crypto.

## Defaults picked

- **What is sent**: the full mix as heard now, 16-bit WAV, the whole song.
- **The yes**: every remix asks ("Use Suno credits?"), with the credits left. Suno sets the price, so it is not named.
- **The iPad app** goes through the bridge: night-roll-ipad docs/plans/2026-12-28-suno-remix-ipad.md.
- **Closeness**: In between (0.6). If the plan refuses the setting, the same remix is asked for without it, and it says so.
- **Instrumental**: no lyrics are sent.
- **Files come only when asked for**, as MP3: Suno counts downloads.
- **Add as track** goes on bar 1 and is a user edit like any recording: one undo.
- **Only a song that is the person's own**: Suno's terms ask for the rights to what is uploaded.

## May it ship to other people?

Suno's terms (effective Sep 3, 2026) do not mention the MCP server, an API or apps built on it, so they neither allow nor
forbid this. Two lines matter: access must be by means Suno makes available, and Suno may not be used to "create, develop
or improve any competing products". Whether a music app competes is Suno's call. Its developer API is a separate programme
for chosen partners. So store builds hide the feature, and the next step is asking Suno.

## A mix, not a remix

Suno performs the song again; it does not balance the tracks. RoEx's Tonn API takes separate tracks and returns a mix, and
Stems export (docs/plans/2026-12-24-stems-export.md) already makes those files. A later story.
