/**
 * Navigation contract convergence — single source for shell consumers.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(resolve(__dirname, "../lib/nav-sections.tsx"), "utf8");
const layout = readFileSync(resolve(__dirname, "../components/layout.tsx"), "utf8");
const mobile = readFileSync(resolve(__dirname, "../components/mobile-nav.tsx"), "utf8");
const commandBar = readFileSync(resolve(__dirname, "../components/command-bar.tsx"), "utf8");

assert.match(nav, /export const NAV_SECTIONS/, "nav-sections exports NAV_SECTIONS");
assert.match(nav, /export function getMobileNavHubs/, "nav-sections exports getMobileNavHubs");
assert.match(nav, /export function getCommandNavItems/, "nav-sections exports getCommandNavItems");

assert.doesNotMatch(layout, /const NAV_SECTIONS\s*=/, "layout must not redefine NAV_SECTIONS");
assert.match(layout, /from "@\/lib\/nav-sections"/, "layout imports nav-sections");
assert.match(layout, /CREATE_ACTIONS/, "layout uses shared CREATE_ACTIONS");

assert.doesNotMatch(mobile, /const MOBILE_SECTIONS: MobileNavSection\[] = \[/, "mobile must not hardcode hub array");
assert.match(mobile, /getMobileNavHubs/, "mobile uses getMobileNavHubs");
assert.match(mobile, /CREATE_ACTIONS/, "mobile uses CREATE_ACTIONS");

assert.doesNotMatch(commandBar, /const NAV_ALL = \[/, "command-bar must not hardcode NAV_ALL array");
assert.match(commandBar, /getCommandNavItems/, "command-bar uses getCommandNavItems");

assert.match(nav, /href:\s*"\/cases"/, "canonical cases route present");
assert.match(nav, /href:\s*"\/dashboard"/, "canonical dashboard route present");

console.log("nav-sections.test.ts PASS");
