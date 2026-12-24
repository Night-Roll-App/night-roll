// src/systems.js — the one list of game-system and maker names the app shows (layer 0; imports edition.js only).
//
// Every word on screen, in Help, in an import message, in a spoken label or in what the AI is told that names a game
// system or its maker comes from here, by key: sysWord("snes") in code, {{snes}} in help/help.html and index.html
// (sysText fills those in). Each key is one pair: [the usual name, a plain one that names nobody].
//
// The switch is CONSOLE_NAMES in src/edition.js: true = the usual names, false = the plain ones, everywhere at once.
// It is chosen when the app is packaged and is not a setting. In a package made with it off, tools/package.mjs also
// blanks the usual half of every pair below, so nothing in that package can show one.
// tests/system-names.test.mjs fails when a name is written anywhere else (tools/system-names.mjs: what counts as a
// name, and the short list of exceptions with the reason for each).
//
// Adding a system: its pairs here, its folder in SYS_DIRS, its colour in player.js PLAYER_COVER_TINT, and its words in
// tools/system-names.mjs. Keep every pair on one line as ["usual", "plain"], no pair without both. The plain names must
// differ from each other: the Library's filters and headings tell systems apart by them.
import { CONSOLE_NAMES } from "./edition.js";

export const SYS_WORDS = {
  // the Retro Player's labels: filters, headings, the grey line under a title, the drawn covers
  "nes": ["NES", "8-bit"],
  "gb": ["Game Boy", "Handheld"],
  "snes": ["SNES", "16-bit"],
  "genesis": ["Genesis", "16-bit FM"],
  "ps1": ["PS1", "32-bit"],
  "ps2": ["PS2", "128-bit"],
  "n64": ["N64", "64-bit"],
  // whole names: folders in File → Open, the import window, sentences
  "nes.long": ["NES", "8-bit console"],
  "gb.long": ["Game Boy", "Handheld console"],
  "gb.mid": ["Game Boy", "handheld"],
  "snes.long": ["Super NES", "16-bit console"],
  "genesis.long": ["Genesis", "16-bit FM console"],
  "ps1.long": ["PlayStation", "32-bit console"],
  "ps2.long": ["PlayStation 2", "128-bit console"],
  "n64.long": ["Nintendo 64", "64-bit console"],
  "snes.full": ["Super Nintendo", "16-bit console"],
  "snes.an": ["an SNES", "a 16-bit"],
  // what a search for the system alone matches, "|" between them (player.js PLAYER_SYSTEMS)
  "nes.search": ["nes|famicom|nintendo entertainment system", "8-bit|8 bit|8bit|8-bit console|nsf"],
  "gb.search": ["game boy|gameboy|gb|gbc|game boy color", "handheld|handheld console|gbs"],
  "snes.search": ["snes|super nes|super nintendo|super famicom|sfc", "16-bit|16 bit|16bit|16-bit console|spc"],
  "genesis.search": ["genesis|mega drive|megadrive|sega", "16-bit fm|16 bit fm|16bit fm|16-bit fm console|vgm"],
  "ps1.search": ["ps1|psx|ps one|playstation|playstation 1", "32-bit|32 bit|32bit|32-bit console|psf"],
  "ps2.search": ["ps2|playstation 2", "128-bit|128 bit|128bit|128-bit console|psf2"],
  "n64.search": ["n64|nintendo 64", "64-bit|64 bit|64bit|64-bit console|usf"],
  // Help's list of the headings, in the order the Library shows them, and its examples of such a search
  "list.sorted": ["listed A–Z", "listed by their bits, then Handheld"],
  "list.nomatch": ["No match", "No match. To see one system, type its bits or a file type: NSF, SPC, VGM, GBS, PSF, PSF2, USF"], // plain: a system's usual name finds nothing, so the line says what does
  "list.order": ["<b>Game Boy</b>, <b>Genesis</b>, <b>N64</b>, <b>NES</b>, <b>PS1</b>, <b>PS2</b>, <b>SNES</b>", "<b>8-bit</b>, <b>16-bit</b>, <b>16-bit FM</b>, <b>32-bit</b>, <b>64-bit</b>, <b>128-bit</b>, <b>Handheld</b>"],
  "list.search": ["type <b>snes</b> or <b>super nintendo</b>, <b>nes</b>, <b>gb</b> or <b>game boy</b>, <b>ps1</b> or <b>playstation</b>, <b>ps2</b>, <b>n64</b> and only that system's games are listed (<b>nes</b> lists NES games, not SNES ones)", "type <b>16-bit</b> or <b>spc</b>, <b>8-bit</b>, <b>handheld</b> or <b>gbs</b>, <b>32-bit</b> or <b>psf</b>, <b>128-bit</b>, <b>64-bit</b> and only that system's games are listed (<b>16-bit</b> lists the .spc games, not the .vgm ones)"],
  // makers, always as the owner of a driver or a chip
  "sonys": ["Sony's", "the"],
  "squares": ["Square's", "the"],
  "bgmMakers": ["Square Enix's", "the maker's"],
  "expansion": ["VRC6, VRC7, FDS, MMC5, Namco 163, Sunsoft 5B", "VRC6, VRC7, MMC5 and others"],
};
// the systems, in the Library's order: [key above, folder under albums/ (never shown, never changes)]
export const SYS_DIRS = [["nes", "nes"], ["gb", "game-boy"], ["snes", "snes"], ["genesis", "genesis"], ["ps1", "ps1"], ["ps2", "ps2"], ["n64", "n64"]];

export function sysWord(key, named = CONSOLE_NAMES) {
  const w = SYS_WORDS[key];
  if (!w) throw new Error("src/systems.js has no word for " + key);
  return w[named ? 0 : 1];
}
export function sysText(text, named = CONSOLE_NAMES) { // {{key}} → its word
  return String(text).replace(/\{\{([\w.]+)\}\}/g, (_, key) => sysWord(key, named));
}
// index.html's own words: every element marked data-systext holds only text (and a placeholder) with {{key}} in it.
// Runs before anything can open the windows those are in.
export function initSystemNames() {
  if (typeof document.querySelectorAll !== "function") return; // the vm harness's document
  for (const el of document.querySelectorAll("[data-systext]")) {
    if (el.placeholder) el.placeholder = sysText(el.placeholder);
    if (!el.children.length) el.textContent = sysText(el.textContent);
  }
}
