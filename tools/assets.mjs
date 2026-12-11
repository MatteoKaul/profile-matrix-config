// Keeps scripts/icons.json and fonts/*.json small and their diffs readable:
//   - every path is rounded to 0.01 units and written as short as SVG allows
//     (icons: 24x24 box, font vectors: 100 units high)
//   - one icon / one glyph per line
//
//   node tools/assets.mjs          rewrite the files in place (after adding an icon or a font)
//   node tools/assets.mjs --check  exit 1 if a file is not in this form (tools/check.mjs)
//
// Coordinates are rounded as absolute positions and written as differences of
// rounded positions, so long relative paths (Simple Icons) do not drift.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCALE = 100; // 0.01 units

// number of a path in SCALE units -> shortest text ("-.5", "12", "1e3" never occurs)
const num = (v) => String(v / SCALE).replace(/^(-?)0\./, "$1.");
// separator between the text so far and a following number: "1.5.5", "1-2", "1 2"
const sep = (d, next) => (!d || next[0] === "-" || (next[0] === "." && /\.\d*$/.test(d)) ? "" : " ");
const joinNums = (list) => list.reduce((s, x) => s + sep(s, x) + x, "");

const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Path data (arc flags separated) -> [[CMD, ...absolute numbers]]; H/V keep one number. */
function parse(d) {
  const tokens = [...d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/g)].map((m) => m[1] || +m[2]);
  const out = [];
  let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0;
  const take = () => {
    if (typeof tokens[i] !== "number") throw new Error(`bad path: ${d}`);
    return tokens[i++];
  };
  while (i < tokens.length) {
    if (typeof tokens[i] === "string") cmd = tokens[i++];
    else if (!cmd) throw new Error(`bad path: ${d}`);
    const lc = cmd.toLowerCase(), rel = cmd === lc;
    if (lc === "z") { out.push(["Z"]); x = sx; y = sy; continue; }
    const v = Array.from({ length: ARGS[lc] }, take);
    if (lc === "h") { x = rel ? x + v[0] : v[0]; out.push(["H", x]); continue; }
    if (lc === "v") { y = rel ? y + v[0] : v[0]; out.push(["V", y]); continue; }
    if (lc === "a") {
      const X = rel ? x + v[5] : v[5], Y = rel ? y + v[6] : v[6];
      out.push(["A", v[0], v[1], v[2], v[3], v[4], X, Y]); x = X; y = Y; continue;
    }
    const abs = v.map((n, j) => (rel ? n + (j % 2 ? y : x) : n));
    x = abs[abs.length - 2]; y = abs[abs.length - 1];
    out.push([lc.toUpperCase(), ...abs]);
    if (lc === "m") { sx = x; sy = y; cmd = rel ? "l" : "L"; } // more pairs after a moveto are linetos
  }
  return out;
}

/** Arc flags may be glued ("011.5" = 0, 1, 1.5): tokenise arcs by hand before parse(). */
function splitArcFlags(d) {
  return d.replace(/([Aa])([^MmLlHhVvCcSsQqTtAaZz]*)/g, (_, c, args) => {
    const out = [];
    let s = args.trim(), n = 0;
    while (s.length) {
      s = s.replace(/^[\s,]+/, "");
      if (!s) break;
      const slot = n % 7;
      let m;
      if (slot === 3 || slot === 4) m = s.match(/^[01]/);
      else m = s.match(/^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/);
      if (!m) throw new Error(`bad arc in ${d}`);
      out.push(m[0]); s = s.slice(m[0].length); n++;
    }
    return `${c}${out.join(" ")} `;
  });
}

/** Absolute commands -> shortest text, positions rounded to 1/SCALE (relative = difference of rounded). */
function write(cmds) {
  let d = "", x = 0, y = 0, sx = 0, sy = 0, last = "";
  const R = (v) => Math.round(v * SCALE);
  const emit = (C, abs, rel) => {
    const a = joinNums(abs), r = joinNums(rel);
    const cmd = r.length <= a.length ? C.toLowerCase() : C, body = cmd === C ? a : r;
    // repeated command letters may be dropped; so may an "l" right after "m" (implicit lineto)
    const same = last === cmd || (last === "m" && cmd === "l") || (last === "M" && cmd === "L");
    d += same ? sep(d, body) + body : cmd + body;
    if (!same || cmd === "m" || cmd === "M") last = cmd;
  };
  for (const [C, ...v] of cmds) {
    if (C === "Z") { d += "z"; x = sx; y = sy; last = "z"; continue; }
    if (C === "H") { const nx = R(v[0]); emit("H", [num(nx)], [num(nx - x)]); x = nx; continue; }
    if (C === "V") { const ny = R(v[0]); emit("V", [num(ny)], [num(ny - y)]); y = ny; continue; }
    if (C === "A") {
      const nx = R(v[5]), ny = R(v[6]), fixed = joinNums([R(v[0]), R(v[1]), R(v[2])].map(num));
      const flags = `${v[3] ? 1 : 0}${v[4] ? 1 : 0}`; // flags need no separators
      emit("A", [`${fixed} ${flags}${joinNums([num(nx), num(ny)])}`], [`${fixed} ${flags}${joinNums([num(nx - x), num(ny - y)])}`]);
      x = nx; y = ny; continue;
    }
    const pts = v.map(R), nx = pts[pts.length - 2], ny = pts[pts.length - 1];
    emit(C, pts.map(num), pts.map((n, j) => num(n - (j % 2 ? y : x))));
    if (C === "M") { sx = nx; sy = ny; }
    x = nx; y = ny;
  }
  return d;
}

export const optimizePath = (d) => write(parse(splitArcFlags(d)));
const optimizeMarkup = (svg) => svg.replace(/ d="([^"]*)"/g, (_, d) => ` d="${optimizePath(d)}"`)
  .replace(/="(-?\d*\.\d{3,})"/g, (_, v) => `="${+(+v).toFixed(2)}"`);

/** JSON with objects expanded down to `depth`, everything deeper on one line. */
export function formatJson(value, depth, indent = "") {
  if (depth <= 0 || !value || typeof value !== "object" || Array.isArray(value)) return JSON.stringify(value);
  const inner = indent + " ";
  return `{\n${Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${formatJson(v, depth - 1, inner)}`).join(",\n")}\n${indent}}`;
}

/** [file, optimize(text) -> text] for every catalog file. */
const FILES = [
  ["scripts/icons.json", (cat) => {
    for (const icon of Object.values(cat.icons)) icon.svg = optimizeMarkup(icon.svg);
    return formatJson(cat, 2); // root -> icons -> one line per icon
  }],
  ...readdirSync(join(ROOT, "fonts")).filter((f) => f.endsWith(".json")).map((f) => [`fonts/${f}`, (font) => {
    if (typeof font.vector === "object") for (const g of Object.values(font.vector.glyphs)) g.d = optimizePath(g.d);
    return formatJson(font, 3); // root -> small -> glyphs -> one line per glyph
  }]),
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  let bad = false;
  for (const [file, optimize] of FILES) {
    const text = readFileSync(join(ROOT, file), "utf8"), out = optimize(JSON.parse(text)) + "\n";
    if (out === text) continue;
    if (check) { bad = true; console.error(`${file} is not optimized: run node tools/assets.mjs`); continue; }
    writeFileSync(join(ROOT, file), out);
    console.log(`${file}: ${text.length} -> ${out.length} bytes`);
  }
  process.exit(bad ? 1 : 0);
}
