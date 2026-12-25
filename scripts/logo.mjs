// Draws the icons of the browser tab and of the phone from src/shared/app-icon/logo.svg. Run: node scripts/logo.mjs
import { readFileSync } from "node:fs";
import sharp from "sharp";

const svg = readFileSync("src/shared/app-icon/logo.svg", "utf8");
const draw = (source, size, to) => sharp(Buffer.from(source), { density: 72 * (size / 64) * 2 }).resize(size, size).png({ compressionLevel: 9 }).toFile(to);
await draw(svg, 256, "src/app/icon.png");
// A phone cuts the corners itself, so there the colour fills the whole square.
await draw(svg.replace(/ {2}<path class="rim".*\n/, "").replaceAll(/(<path class="body" d=")[^"]+/g, "$1M0 0H64V64H0Z"), 180, "src/app/apple-icon.png");
