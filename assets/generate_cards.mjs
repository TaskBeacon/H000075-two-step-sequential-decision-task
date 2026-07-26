import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_PATH || "sharp");
const outputDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "cards");
fs.mkdirSync(outputDir, { recursive: true });

const palettes = {
  stage1: { border: "#c49116", fill: "#fff6d8", accent: "#6f5310" },
  pink: { border: "#c24f86", fill: "#fff0f6", accent: "#7e244d" },
  blue: { border: "#2879b8", fill: "#edf7ff", accent: "#164f7c" },
};

const symbols = {
  stage1_a: '<path d="M130 110h160v42H205v58h70v42h-70v58h85v42H130z"/>',
  stage1_b: '<circle cx="210" cy="210" r="105" fill="none" stroke-width="35"/><path d="M210 85v250M85 210h250" fill="none" stroke-width="35"/>',
  pink_1: '<path d="M110 120h200L210 210l100 90H110l100-90z"/>',
  pink_2: '<path d="M210 95l105 210H105z"/><circle cx="210" cy="230" r="42" fill="#fff0f6"/>',
  blue_1: '<path d="M105 115h85v85h85v-85h40v190h-85v-85h-85v85h-40z"/>',
  blue_2: '<circle cx="150" cy="160" r="55"/><circle cx="270" cy="160" r="55"/><circle cx="210" cy="275" r="55"/>',
  practice_stage1_a: '<path d="M105 125h210v48H185v55h105v48H185v55h130v48H105z"/>',
  practice_stage1_b: '<path d="M110 105h55v95h90v-95h55v210h-55v-65h-90v65h-55z"/>',
  practice_pink_1: '<path d="M100 210l110-110 110 110-110 110z"/><circle cx="210" cy="210" r="38" fill="#fff0f6"/>',
  practice_pink_2: '<path d="M105 120h210l-45 90 45 90H105l45-90z"/>',
  practice_blue_1: '<path d="M100 115h220v55h-80v135h80v55H100v-55h80V170h-80z"/>',
  practice_blue_2: '<path d="M115 125h190v55h-65v60h65v55H115v-55h65v-60h-65z"/>',
};

function paletteFor(name) {
  if (name.includes("stage1")) return palettes.stage1;
  if (name.includes("pink")) return palettes.pink;
  return palettes.blue;
}

function cardSvg(name) {
  const palette = paletteFor(name);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420">
  <rect width="420" height="420" fill="#f7f8fa"/>
  <rect x="24" y="24" width="372" height="372" rx="24" fill="${palette.fill}" stroke="${palette.border}" stroke-width="14"/>
  <g fill="${palette.accent}" stroke="${palette.accent}" stroke-linejoin="round">${symbols[name]}</g>
</svg>`;
}

for (const name of Object.keys(symbols)) {
  const svg = cardSvg(name);
  fs.writeFileSync(path.join(outputDir, `${name}.svg`), svg, "utf8");
  await sharp(Buffer.from(svg)).png().toFile(path.join(outputDir, `${name}.png`));
}

const coinSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420">
  <rect width="420" height="420" fill="#f7f8fa"/>
  <circle cx="210" cy="210" r="145" fill="#f6c945" stroke="#b98208" stroke-width="18"/>
  <circle cx="210" cy="210" r="112" fill="#ffe47d" stroke="#d69d13" stroke-width="8"/>
  <path d="M210 105l27 65 70 6-53 46 16 69-60-36-60 36 16-69-53-46 70-6z" fill="#b98208"/>
</svg>`;
fs.writeFileSync(path.join(outputDir, "coin.svg"), coinSvg, "utf8");
await sharp(Buffer.from(coinSvg)).png().toFile(path.join(outputDir, "coin.png"));

console.log(`Generated ${Object.keys(symbols).length + 1} task assets in ${outputDir}`);
