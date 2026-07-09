// Renderiza um .tmj para PNG compondo os tiles dos tilesets, pra inspeção visual
// local (o buildmap do WA não gera thumbnail renderizado). Puro JS via pngjs.
//
// Uso: node scripts/preview.mjs [mapa.tmj]  (default: alxan.tmj)
// Saída: <mapa>-preview.png

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, basename } from "node:path";
import { PNG } from "pngjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const mapFile = process.argv[2] || "alxan.tmj";
const map = JSON.parse(readFileSync(join(ROOT, mapFile), "utf8"));
const TS = map.tilewidth; // 32

// Carrega tilesets (ordena por firstgid desc pra achar o dono de um gid rápido)
const tilesets = map.tilesets
  .map((t) => {
    const png = PNG.sync.read(readFileSync(join(ROOT, t.image)));
    return { firstgid: t.firstgid, columns: t.columns, png };
  })
  .sort((a, b) => b.firstgid - a.firstgid);

function tilesetFor(gid) {
  return tilesets.find((t) => gid >= t.firstgid);
}

const out = new PNG({ width: map.width * TS, height: map.height * TS });
// fundo cinza-escuro
for (let i = 0; i < out.data.length; i += 4) {
  out.data[i] = 34;
  out.data[i + 1] = 34;
  out.data[i + 2] = 38;
  out.data[i + 3] = 255;
}

function blit(gid, dx, dy) {
  const ts = tilesetFor(gid);
  if (!ts) return;
  const local = gid - ts.firstgid;
  const sx = (local % ts.columns) * TS;
  const sy = Math.floor(local / ts.columns) * TS;
  const src = ts.png;
  for (let y = 0; y < TS; y++) {
    for (let x = 0; x < TS; x++) {
      const si = ((sy + y) * src.width + (sx + x)) * 4;
      const a = src.data[si + 3];
      if (a === 0) continue; // respeita transparência
      const di = ((dy + y) * out.width + (dx + x)) * 4;
      // alpha over
      const af = a / 255;
      out.data[di] = src.data[si] * af + out.data[di] * (1 - af);
      out.data[di + 1] = src.data[si + 1] * af + out.data[di + 1] * (1 - af);
      out.data[di + 2] = src.data[si + 2] * af + out.data[di + 2] * (1 - af);
      out.data[di + 3] = 255;
    }
  }
}

// Renderiza só as camadas visuais (pula collisions/start; opcionalmente marca-as)
const visual = new Set(["floor", "walls", "furniture", "above"]);
for (const l of map.layers) {
  if (l.type !== "tilelayer" || !visual.has(l.name)) continue;
  for (let i = 0; i < l.data.length; i++) {
    const gid = l.data[i];
    if (!gid) continue;
    const x = (i % map.width) * TS;
    const y = Math.floor(i / map.width) * TS;
    blit(gid, x, y);
  }
}

// Marca o spawn (retângulo verde) e as portas ficam visíveis como gaps
const startLayer = map.layers.find((l) => l.name === "start");
if (startLayer) {
  startLayer.data.forEach((gid, i) => {
    if (!gid) return;
    const px = (i % map.width) * TS;
    const py = Math.floor(i / map.width) * TS;
    for (let y = 0; y < TS; y++)
      for (let x = 0; x < TS; x++) {
        const di = ((py + y) * out.width + (px + x)) * 4;
        out.data[di] = 60;
        out.data[di + 1] = 220;
        out.data[di + 2] = 90;
        out.data[di + 3] = 255;
      }
  });
}

// Contorno das zonas interativas (áreas): JITSI = azul, SILENT = laranja
const areaLayer = map.layers.find((l) => l.type === "objectgroup" && l.name === "areas");
if (areaLayer) {
  for (const o of areaLayer.objects || []) {
    const isJitsi = (o.properties || []).some((p) => p.name === "jitsiRoom");
    const col = isJitsi ? [70, 140, 255] : [255, 150, 40];
    const x0 = Math.round(o.x), y0 = Math.round(o.y);
    const x1 = Math.round(o.x + o.width), y1 = Math.round(o.y + o.height);
    const stroke = (px, py) => {
      if (px < 0 || py < 0 || px >= out.width || py >= out.height) return;
      const di = (py * out.width + px) * 4;
      out.data[di] = col[0]; out.data[di + 1] = col[1]; out.data[di + 2] = col[2]; out.data[di + 3] = 255;
    };
    for (let t = 0; t < 3; t++) {
      for (let px = x0; px < x1; px++) { stroke(px, y0 + t); stroke(px, y1 - 1 - t); }
      for (let py = y0; py < y1; py++) { stroke(x0 + t, py); stroke(x1 - 1 - t, py); }
    }
  }
}

const outName = basename(mapFile).replace(/\.tmj$/, "") + "-preview.png";
writeFileSync(join(ROOT, outName), PNG.sync.write(out));
console.log(`${outName} gerado (${out.width}x${out.height}px)`);
