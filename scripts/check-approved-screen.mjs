// A pull request that changes the app's screens says which approved screen it follows (AGENTS.md, step 5):
//   Approved screen: training-overview
//   Approved screen: none, <what the owner approved instead>   (the screen is not in the list yet)
//   Approved screen: no visual change
// The ids are in design/schvalene.md in the private repository aurin-domov, which this public CI cannot read,
// so it only checks that the line is there. Whether it is true is for the reviewer.
//   node scripts/check-approved-screen.mjs <base> <head>   (the description in PR_BODY)
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const SCREENS = /^ios-native\/(Aurin\/(Screens|Design)|Aurin(Watch|Widgets?)[^/]*)\/.*\.swift$/;

export const changedScreens = files => files.filter(file => SCREENS.test(file));

export function approvedScreen(body) {
  const text = (body ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const line = text.match(/^[ \t>*-]*Approved screen:[ \t*]*(.+?)[ \t\r]*$/mi)?.[1].replace(/`/g, "").trim();
  if (!line) return null;
  if (/^no visual change\.?$/i.test(line)) return "no visual change";
  if (/^none,? *(<|$)/i.test(line)) return null;
  if (/^none, *\S{3}/i.test(line)) return line;
  return /^(?!none$)[a-z0-9]+(-[a-z0-9]+)*(, ?[a-z0-9]+(-[a-z0-9]+)*)*$/.test(line) ? line : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const range = `${process.argv[2] ?? "origin/main"}...${process.argv[3] ?? "HEAD"}`;
  const files = changedScreens(execFileSync("git", ["diff", "--name-only", range], { encoding: "utf8" }).split("\n"));
  const line = approvedScreen(process.env.PR_BODY);
  if (files.length && !line) {
    console.error("::error::This pull request changes screens but does not name the approved screen it follows.");
    for (const file of files) console.error(` - ${file}`);
    console.error('Add a line "Approved screen: <id from design/schvalene.md in aurin-domov>" to the description,');
    console.error('"Approved screen: none, <what the owner approved instead>" when the screen is not in the list yet,');
    console.error('or "Approved screen: no visual change" when nothing the user sees changes.');
    process.exit(1);
  }
  console.log(files.length ? `Approved screen: ${line}` : "No screen was changed.");
}
