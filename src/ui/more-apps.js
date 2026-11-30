// src/ui/more-apps.js — "Night Roll apps" (Josh, 2026-11-30: "there's no
// information about Night Roll as an overarching platform… no information
// about the other apps at all"). The same four rows as the native apps'
// NightRollApps.swift (night-roll-ipad, -guitar, -tuner). The DAW shows them
// in File ▾ About (#aboutapps), the Retro Player at the end of its Help tab.
// The app in use says "You're here"; the others open their App Store page in
// a new tab (an iOS shell hands apps.apple.com to the system: the App Store).
import { PLAYER } from "../edition.js";

export const NR_APPS = [
  {id: "night-roll", name: "Night Roll", mascot: "Nocturno", line: "Retro music studio · DAW · AI tutor", devices: "iPad", price: "$4.99", storeId: 6826748263},
  {id: "fretworks", name: "Night Roll Fretworks", mascot: "Wingvey Dragonsteen", line: "Guitar practice that listens", devices: "iPad", price: "$14.99", storeId: 6826748497},
  {id: "tuner", name: "Night Roll Tuner", mascot: "Echo", line: "Needle and strobe tuner", devices: "iPad", price: "Free", storeId: 6826748599},
  {id: "retro-player", name: "Night Roll Retro Player", mascot: "Spoony", line: "Your game music, note by note", devices: "iPhone + iPad", price: "$2.99", storeId: 6840432330},
];
export const NR_APPS_SITE = "https://nightrollapp.com/";
// which row is this app: the player edition is the Retro Player, every other edition is Night Roll
export function nrAppHere() { return PLAYER ? "retro-player" : "night-roll"; }
export function nrAppStoreURL(app) { return "https://apps.apple.com/app/id" + app.storeId; }
export function nrAppIcon(app) { return "icons/apps/" + app.id + "-256.png"; }
// The block's DOM: a heading, one row per app, and (withSite) the website — About has its own Website line below it.
// `here` overrides the edition (tests).
export function nrAppsBlock(here, withSite) {
  const me = here || nrAppHere();
  const wrap = document.createElement("div"); wrap.className = "nrapps"; wrap.id = "nrapps";
  const h = document.createElement("div"); h.className = "nrappshead"; h.textContent = "NIGHT ROLL APPS";
  wrap.appendChild(h);
  for (const app of NR_APPS) {
    const row = document.createElement("div"); row.className = "nrapp"; row.id = "nr-app-" + app.id;
    row.setAttribute("data-here", app.id === me ? "here" : "store");
    const img = document.createElement("img"); img.src = nrAppIcon(app); img.alt = app.mascot; img.width = 48; img.height = 48; img.className = "nrappicon";
    const text = document.createElement("div"); text.className = "nrapptext";
    const name = document.createElement("b"); name.textContent = app.name;
    const line = document.createElement("span"); line.textContent = app.line;
    const meta = document.createElement("span"); meta.className = "meta"; meta.textContent = app.devices + " · " + app.price;
    text.append(name, line, meta);
    row.append(img, text);
    if (app.id === me) {
      const t = document.createElement("span"); t.className = "nrapphere meta"; t.textContent = "You're here";
      row.appendChild(t);
    } else {
      const a = document.createElement("a"); a.className = "nrappstore"; a.id = "nr-app-store-" + app.id;
      a.href = nrAppStoreURL(app); a.target = "_blank"; a.rel = "noopener"; a.textContent = "View in App Store";
      a.setAttribute("aria-label", "View " + app.name + " in the App Store");
      row.appendChild(a);
    }
    wrap.appendChild(row);
  }
  if (withSite) {
    const site = document.createElement("a"); site.className = "nrappsite"; site.href = NR_APPS_SITE; site.target = "_blank"; site.rel = "noopener"; site.textContent = "nightrollapp.com";
    wrap.appendChild(site);
  }
  return wrap;
}
// About's block, filled once (About opens many times)
export function nrAppsFill(el) {
  if (!el || el.firstChild) return;
  el.appendChild(nrAppsBlock(null, false));
}
