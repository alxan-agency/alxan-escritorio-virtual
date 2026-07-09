// Gerador do mapa do escritório virtual da Alxan (WorkAdventure / Tiled TMJ).
// A planta é descrita como dados (retângulos de sala + portas); o script emite
// as camadas floor/walls/collisions/start com os GIDs decifrados do office.tmj.
//
// Uso: node scripts/generate-map.mjs
// Saída: alxan.tmj (na raiz do projeto)

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// ---------------------------------------------------------------------------
// GIDs (decifrados por engenharia reversa do office.tmj — mesmos tilesets/firstgid)
// ---------------------------------------------------------------------------
const T = {
  FLOOR: 725, // WA_Room_Builder — piso padrão
  WALL_H: 479, // parede horizontal (coroa/topo)
  WALL_V: 477, // parede vertical
  BODY: 685, // corpo/volume de parede (face frontal)
  TL: 403, // canto superior-esquerdo
  TR: 404, // canto superior-direito
  BL: 433, // canto inferior-esquerdo
  BR: 429, // canto inferior-direito
  COLLIDE: 3, // WA_Special_Zones — colisão
  START: 2, // WA_Special_Zones — spawn
};

// ---------------------------------------------------------------------------
// Dimensões do mapa (em tiles)
// ---------------------------------------------------------------------------
const W = 46;
const H = 35;

// ---------------------------------------------------------------------------
// Planta — cada sala é o retângulo EXTERNO de parede (bordas inclusivas).
// O piso preenche o interior; as paredes ficam no perímetro. Salas adjacentes
// compartilham a parede (mesma célula), o que economiza espaço e conecta bem.
// ---------------------------------------------------------------------------
const rooms = [
  // --- Setor esquerdo: diretoria (salas grandes) ---
  { key: "marcelo", label: "DIRETORIA · MARCELO", x0: 1, y0: 1, x1: 15, y1: 10 },
  { key: "carlos", label: "DIRETORIA · CARLOS", x0: 1, y0: 10, x1: 15, y1: 20 },
  // --- Centro: recepção (hub + spawn) ---
  { key: "recepcao", label: "RECEPÇÃO", x0: 15, y0: 1, x1: 31, y1: 20 },
  // --- Direita: salas de reunião ---
  { key: "reuniao1", label: "SALA DE REUNIÃO 1", x0: 31, y0: 1, x1: 45, y1: 10 },
  { key: "reuniao2", label: "SALA DE REUNIÃO 2", x0: 31, y0: 10, x1: 45, y1: 20 },
  // --- Corredor horizontal conectando os dois blocos ---
  { key: "corredor", label: "", x0: 1, y0: 20, x1: 45, y1: 24, corridor: true },
  // --- Faixa inferior: salas individuais + convivência/café ---
  { key: "natan", label: "NATAN", x0: 1, y0: 24, x1: 10, y1: 34 },
  { key: "lucas", label: "LUCAS", x0: 10, y0: 24, x1: 19, y1: 34 },
  { key: "vaga3", label: "VAGA", x0: 19, y0: 24, x1: 28, y1: 34 },
  { key: "vaga4", label: "VAGA", x0: 28, y0: 24, x1: 37, y1: 34 },
  { key: "conviv", label: "CONVIVÊNCIA · CAFÉ", x0: 37, y0: 24, x1: 45, y1: 34 },
];

// Portas (aberturas de 1-2 tiles): posição onde a parede vira passagem.
// Cada porta é {x, y} e (opcional) w para largura horizontal / h para vertical.
const doors = [
  // salas superiores <-> recepção (paredes verticais x15 e x31)
  { x: 15, y: 5, h: 2 }, // Marcelo <-> Recepção
  { x: 15, y: 15, h: 2 }, // Carlos <-> Recepção
  { x: 31, y: 5, h: 2 }, // Reunião 1 <-> Recepção
  { x: 31, y: 15, h: 2 }, // Reunião 2 <-> Recepção
  // recepção <-> corredor (parede horizontal y20)
  { x: 22, y: 20, w: 3 },
  // corredor <-> salas inferiores (parede horizontal y24)
  { x: 5, y: 24, w: 2 }, // Natan
  { x: 14, y: 24, w: 2 }, // Lucas
  { x: 23, y: 24, w: 2 }, // Vaga 3
  { x: 32, y: 24, w: 2 }, // Vaga 4
  { x: 41, y: 24, w: 2 }, // Convivência/Café
];

// Ponto de nascimento (spawn) — dentro da recepção, perto da entrada.
const spawn = { x: 23, y: 4 };

// ---------------------------------------------------------------------------
// Buffers das camadas (0 = vazio)
// ---------------------------------------------------------------------------
const floor = new Array(W * H).fill(0);
const walls = new Array(W * H).fill(0);
const collide = new Array(W * H).fill(0);
const start = new Array(W * H).fill(0);

const idx = (x, y) => y * W + x;
const inBounds = (x, y) => x >= 0 && x < W && y >= 0 && y < H;

function setFloor(x, y) {
  if (inBounds(x, y)) floor[idx(x, y)] = T.FLOOR;
}
function setWall(x, y, gid) {
  if (!inBounds(x, y)) return;
  walls[idx(x, y)] = gid;
  collide[idx(x, y)] = T.COLLIDE;
}

// 1) Piso: interior de cada sala + corredor
for (const r of rooms) {
  for (let y = r.y0 + 1; y < r.y1; y++) {
    for (let x = r.x0 + 1; x < r.x1; x++) setFloor(x, y);
  }
}

// 2) Paredes: perímetro de cada sala (corredor também ganha borda externa)
for (const r of rooms) {
  for (let x = r.x0; x <= r.x1; x++) {
    setWall(x, r.y0, T.WALL_H); // topo
    setWall(x, r.y1, T.WALL_H); // base
  }
  for (let y = r.y0; y <= r.y1; y++) {
    setWall(r.x0, y, T.WALL_V); // esquerda
    setWall(r.x1, y, T.WALL_V); // direita
  }
  // cantos
  setWall(r.x0, r.y0, T.TL);
  setWall(r.x1, r.y0, T.TR);
  setWall(r.x0, r.y1, T.BL);
  setWall(r.x1, r.y1, T.BR);
}

// 3) Portas: abrem a parede (piso + sem colisão)
function openDoor(d) {
  const w = d.w || 1;
  const h = d.h || 1;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = d.x + dx;
      const y = d.y + dy;
      if (!inBounds(x, y)) continue;
      walls[idx(x, y)] = 0;
      collide[idx(x, y)] = 0;
      floor[idx(x, y)] = T.FLOOR;
    }
  }
}
doors.forEach(openDoor);

// 4) Spawn
setFloor(spawn.x, spawn.y);
start[idx(spawn.x, spawn.y)] = T.START;

// ---------------------------------------------------------------------------
// Montagem do TMJ — reusa o array de tilesets do office.tmj (mesmos firstgid)
// ---------------------------------------------------------------------------
const office = JSON.parse(readFileSync(join(ROOT, "office.tmj"), "utf8"));

const layer = (name, data, extra = {}) => ({
  id: extra.id,
  name,
  type: "tilelayer",
  width: W,
  height: H,
  x: 0,
  y: 0,
  opacity: 1,
  visible: true,
  data,
  ...(extra.properties ? { properties: extra.properties } : {}),
});

const map = {
  compressionlevel: -1,
  width: W,
  height: H,
  tilewidth: 32,
  tileheight: 32,
  infinite: false,
  orientation: "orthogonal",
  renderorder: "right-down",
  type: "map",
  version: office.version ?? "1.10",
  tiledversion: office.tiledversion ?? "1.11.0",
  nextlayerid: 10,
  nextobjectid: 1,
  tilesets: office.tilesets,
  layers: [
    layer("floor", floor, { id: 1 }),
    layer("walls", walls, { id: 2 }),
    layer("collisions", collide, { id: 3 }),
    layer("start", start, { id: 4 }),
    { id: 5, name: "floorLayer", type: "objectgroup", visible: true, opacity: 1, x: 0, y: 0, draworder: "topdown", objects: [] },
  ],
  properties: [
    { name: "mapName", type: "string", value: "Escritório Alxan" },
    { name: "mapDescription", type: "string", value: "Escritório virtual da Alxan" },
    { name: "script", type: "string", value: "src/main.ts" },
    {
      name: "mapCopyright",
      type: "string",
      value: "Alxan · tilesets WorkAdventure CC-BY-SA 3.0",
    },
  ],
};

writeFileSync(join(ROOT, "alxan.tmj"), JSON.stringify(map, null, 1));

// Resumo no terminal
const nWalls = walls.filter((v) => v > 0).length;
const nFloor = floor.filter((v) => v > 0).length;
console.log(`alxan.tmj gerado: ${W}x${H} tiles`);
console.log(`  salas: ${rooms.filter((r) => !r.corridor).length} + corredor`);
console.log(`  piso: ${nFloor} tiles | paredes: ${nWalls} tiles | portas: ${doors.length}`);
console.log(`  spawn: (${spawn.x}, ${spawn.y}) na recepção`);
