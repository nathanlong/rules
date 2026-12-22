#!/usr/bin/env node
// Creates a new game in src/content/games/ with its frontmatter filled in.
// Prompts mirror the games schema in src/content.config.ts, so a file this
// writes passes the build. Usage: npm run new
import { existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import slugify from "slugify";
import { GAME_TAGS } from "../src/data/tags.ts";

const gamesDir = fileURLToPath(new URL("../src/content/games/", import.meta.url));
const rl = createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
const cancel = () => {
  console.log("\nCancelled, nothing written.");
  process.exit(130);
};
rl.on("SIGINT", cancel);

const color = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = color(32);
const red = color(31);
const dim = color(2);

/** Asks until `parse` returns a value instead of throwing. Empty input uses `fallback` when given. */
async function ask(question, { fallback, parse = (v) => v } = {}) {
  const hint = fallback === undefined ? "" : dim(` (${fallback === "" ? "optional" : fallback})`);
  for (;;) {
    process.stdout.write(`${green("?")} ${question}${hint} `);
    const { value, done } = await lines.next();
    if (done) cancel();
    const raw = value.trim();
    if (raw === "" && fallback !== undefined) return fallback === "" ? undefined : parse(String(fallback));
    try {
      return parse(raw);
    } catch (err) {
      console.log(red(`  x ${err.message}`));
    }
  }
}

const required =
  (min = 1) =>
  (v) => {
    if (v.length < min) throw new Error(min > 1 ? `Needs at least ${min} characters` : "Required");
    return v;
  };
const positiveInt = (v) => {
  if (!/^\d+$/.test(v) || Number(v) < 1) throw new Error("Enter a whole number, 1 or more");
  return Number(v);
};

/** Plain YAML scalar when safe, double-quoted otherwise (e.g. "Bluff: then win", "#1 game"). */
function yamlString(s) {
  const plain =
    /^[^\s\-?:,\[\]{}#&*!|>'"%@`]/.test(s) && !/: |\s#|:$/.test(s) && !/^(true|false|null|yes|no|~|[\d.]+)$/i.test(s);
  return plain ? s : JSON.stringify(s);
}

const today = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

console.log("\nCreating a new game...\n");

const title = await ask("Title?", { parse: required() });
const slug = await ask("Slug? (becomes the URL)", {
  fallback: slugify(title, { lower: true, strict: true }),
  parse: (v) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v)) throw new Error("Lowercase letters and numbers, separated by dashes");
    if (existsSync(`${gamesDir}${v}.md`)) throw new Error(`A game with that slug already exists: ${v}.md`);
    return v;
  },
});
const description = await ask("Description? (used for the meta description)", { parse: required(10) });
const minplayers = await ask("Min players?", { parse: positiveInt });
const maxplayers = await ask("Max players?", {
  parse: (v) => {
    const n = positiveInt(v);
    if (n < minplayers) throw new Error(`Must be at least ${minplayers}`);
    return n;
  },
});
const bestplayers = await ask("Best player count? (a number or range like 4-6)", {
  fallback: "",
  parse: (v) => {
    const m = v.match(/^(\d+)(?:-(\d+))?$/);
    if (!m || (m[2] && Number(m[2]) < Number(m[1]))) throw new Error("Enter a number like 5 or a range like 4-6");
    return m[2] ? v : Number(v);
  },
});
const time = await ask("Play time in minutes?", { fallback: "", parse: positiveInt });
const equipment = await ask("Equipment?", { fallback: "" });
const designer = await ask("Designer?", { fallback: "" });

console.log(GAME_TAGS.map((tag, i) => dim(`  ${String(i + 1).padStart(2)}. ${tag}`)).join("\n"));
const tags = await ask("Tags? (numbers, comma-separated)", {
  parse: (v) => {
    const picks = [...new Set(v.split(/[\s,]+/).filter(Boolean))];
    if (picks.length === 0) throw new Error("Pick at least one tag");
    return picks.map((p) => {
      const tag = GAME_TAGS[Number(p) - 1];
      if (!/^\d+$/.test(p) || !tag) throw new Error(`"${p}" isn't one of the numbers above`);
      return tag;
    });
  },
});
rl.close();

const optional = (key, value) =>
  value === undefined ? [] : [`${key}: ${typeof value === "string" ? yamlString(value) : value}`];
const frontmatter = [
  `title: ${yamlString(title)}`,
  `description: ${yamlString(description)}`,
  `minplayers: ${minplayers}`,
  `maxplayers: ${maxplayers}`,
  ...optional("bestplayers", bestplayers),
  ...optional("time", time),
  ...optional("equipment", equipment),
  ...optional("designer", designer),
  `date: ${today()}`,
  "tags:",
  ...tags.map((tag) => `  - ${tag}`),
];

const body = `> A sentence or two on what makes ${title} fun.

## Setup

## Play

## Scoring
`;

const path = `${gamesDir}${slug}.md`;
writeFileSync(path, `---\n${frontmatter.join("\n")}\n---\n\n${body}`, { flag: "wx" });
console.log(`\n${green("✓")} Created src/content/games/${slug}.md`);
