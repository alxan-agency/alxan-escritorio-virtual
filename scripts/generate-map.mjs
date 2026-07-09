// Gerador do mapa do escritório virtual da Alxan (WorkAdventure / Tiled TMJ).
// A planta é descrita como dados (retângulos de sala + portas + móveis + zonas);
// o script emite as camadas floor/walls/collisions/start/furniture + as áreas
// interativas (JITSI / SILENT), com GIDs decifrados do office.tmj/conference.tmj.
//
// Uso: node scripts/generate-map.mjs   →   Saída: alxan.tmj

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// ---------------------------------------------------------------------------
// GIDs (engenharia reversa do office.tmj — mesmos tilesets/firstgid)
// ---------------------------------------------------------------------------
const T = {
  FLOOR: 725,
  WALL_H: 479,
  WALL_V: 477,
  TL: 403, TR: 404, BL: 433, BR: 429,
  COLLIDE: 3,
  START: 2,
};

// Carimbos de móveis (blocos de GIDs extraídos do office.tmj; 0 = transparente).
const STAMP = {
  // mesa de reunião com cadeiras + monitores (6 largura x 5 altura)
  mesaReuniao: [
    [1496, 1497, 1496, 1497, 1496, 1497],
    [1509, 1510, 1509, 1510, 1509, 1510],
    [111, 112, 111, 112, 111, 112],
    [121, 122, 121, 122, 121, 122],
    [1511, 1512, 1511, 1512, 1511, 1512],
  ],
  // mesa de trabalho individual com PC (2x2)
  mesaIndividual: [
    [1154, 1155],
    [1179, 1180],
  ],
  // quadro branco / lousa (3x3)
  quadro: [
    [142, 143, 144],
    [152, 153, 154],
    [162, 163, 164],
  ],
};

const W = 46;
const H = 35;

// ---------------------------------------------------------------------------
// Planta — retângulo EXTERNO de parede (bordas inclusivas); piso preenche dentro
// ---------------------------------------------------------------------------
const rooms = [
  { key: "marcelo", label: "DIRETORIA · MARCELO", x0: 1, y0: 1, x1: 15, y1: 10 },
  { key: "carlos", label: "DIRETORIA · CARLOS", x0: 1, y0: 10, x1: 15, y1: 20 },
  { key: "recepcao", label: "RECEPÇÃO", x0: 15, y0: 1, x1: 31, y1: 20 },
  { key: "reuniao1", label: "SALA DE REUNIÃO 1", x0: 31, y0: 1, x1: 45, y1: 10 },
  { key: "reuniao2", label: "SALA DE REUNIÃO 2", x0: 31, y0: 10, x1: 45, y1: 20 },
  { key: "corredor", label: "", x0: 1, y0: 20, x1: 45, y1: 24, corridor: true },
  { key: "natan", label: "NATAN", x0: 1, y0: 24, x1: 10, y1: 34 },
  { key: "lucas", label: "LUCAS", x0: 10, y0: 24, x1: 19, y1: 34 },
  { key: "vaga3", label: "VAGA", x0: 19, y0: 24, x1: 28, y1: 34 },
  { key: "vaga4", label: "VAGA", x0: 28, y0: 24, x1: 37, y1: 34 },
  { key: "conviv", label: "CONVIVÊNCIA · CAFÉ", x0: 37, y0: 24, x1: 45, y1: 34 },
];

const doors = [
  { x: 15, y: 5, h: 2 },
  { x: 15, y: 15, h: 2 },
  { x: 31, y: 5, h: 2 },
  { x: 31, y: 15, h: 2 },
  { x: 22, y: 20, w: 3 },
  { x: 5, y: 24, w: 2 },
  { x: 14, y: 24, w: 2 },
  { x: 23, y: 24, w: 2 },
  { x: 32, y: 24, w: 2 },
  { x: 41, y: 24, w: 2 },
];

const spawn = { x: 23, y: 4 };

// Móveis: {stamp, x, y, collide?} — x,y = canto superior-esquerdo (em tiles)
const furnitureItems = [
  { stamp: "mesaReuniao", x: 36, y: 3, collide: true }, // Reunião 1
  { stamp: "mesaReuniao", x: 36, y: 13, collide: true }, // Reunião 2
  { stamp: "mesaReuniao", x: 5, y: 3, collide: true }, // Diretoria Marcelo
  { stamp: "mesaReuniao", x: 5, y: 13, collide: true }, // Diretoria Carlos
  { stamp: "mesaIndividual", x: 4, y: 28, collide: true }, // Natan
  { stamp: "mesaIndividual", x: 13, y: 28, collide: true }, // Lucas
  { stamp: "mesaIndividual", x: 22, y: 28, collide: true }, // Vaga 3
  { stamp: "mesaIndividual", x: 31, y: 28, collide: true }, // Vaga 4
  { stamp: "quadro", x: 40, y: 3 }, // Reunião 1 (lousa)
  { stamp: "quadro", x: 40, y: 13 }, // Reunião 2 (lousa)
  { stamp: "quadro", x: 17, y: 3 }, // Recepção (avisos)
  { stamp: "quadro", x: 39, y: 26 }, // Convivência/Café
];

// Zonas interativas: JITSI (vídeo em grupo) e SILENT (foco). Interior da sala.
const areas = [
  { room: "reuniao1", jitsi: "alxan-reuniao-1" },
  { room: "reuniao2", jitsi: "alxan-reuniao-2" },
  { room: "marcelo", jitsi: "alxan-diretoria-marcelo" },
  { room: "carlos", jitsi: "alxan-diretoria-carlos" },
  { room: "natan", silent: true },
  { room: "lucas", silent: true },
  { room: "vaga3", silent: true },
  { room: "vaga4", silent: true },
];

// ---------------------------------------------------------------------------
// Buffers das camadas
// ---------------------------------------------------------------------------
const floor = new Array(W * H).fill(0);
const walls = new Array(W * H).fill(0);
const collide = new Array(W * H).fill(0);
const start = new Array(W * H).fill(0);
const furniture = new Array(W * H).fill(0);

const idx = (x, y) => y * W + x;
const inBounds = (x, y) => x >= 0 && x < W && y >= 0 && y < H;
const setFloor = (x, y) => inBounds(x, y) && (floor[idx(x, y)] = T.FLOOR);
function setWall(x, y, gid) {
  if (!inBounds(x, y)) return;
  walls[idx(x, y)] = gid;
  collide[idx(x, y)] = T.COLLIDE;
}

// 1) Piso
for (const r of rooms)
  for (let y = r.y0 + 1; y < r.y1; y++)
    for (let x = r.x0 + 1; x < r.x1; x++) setFloor(x, y);

// 2) Paredes
for (const r of rooms) {
  for (let x = r.x0; x <= r.x1; x++) {
    setWall(x, r.y0, T.WALL_H);
    setWall(x, r.y1, T.WALL_H);
  }
  for (let y = r.y0; y <= r.y1; y++) {
    setWall(r.x0, y, T.WALL_V);
    setWall(r.x1, y, T.WALL_V);
  }
  setWall(r.x0, r.y0, T.TL);
  setWall(r.x1, r.y0, T.TR);
  setWall(r.x0, r.y1, T.BL);
  setWall(r.x1, r.y1, T.BR);
}

// 3) Portas
for (const d of doors) {
  const w = d.w || 1, h = d.h || 1;
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) {
      const x = d.x + dx, y = d.y + dy;
      if (!inBounds(x, y)) continue;
      walls[idx(x, y)] = 0;
      collide[idx(x, y)] = 0;
      floor[idx(x, y)] = T.FLOOR;
    }
}

// 4) Spawn
setFloor(spawn.x, spawn.y);
start[idx(spawn.x, spawn.y)] = T.START;

// 5) Móveis (stamps) + colisão opcional
for (const item of furnitureItems) {
  const grid = STAMP[item.stamp];
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c < grid[r].length; c++) {
      const gid = grid[r][c];
      if (!gid) continue;
      const x = item.x + c, y = item.y + r;
      if (!inBounds(x, y)) continue;
      furniture[idx(x, y)] = gid;
      if (item.collide) collide[idx(x, y)] = T.COLLIDE;
    }
}

// ---------------------------------------------------------------------------
// Montagem do TMJ (reusa tilesets do office.tmj)
// ---------------------------------------------------------------------------
const office = JSON.parse(readFileSync(join(ROOT, "office.tmj"), "utf8"));

const tileLayer = (name, data, id) => ({
  id, name, type: "tilelayer",
  width: W, height: H, x: 0, y: 0, opacity: 1, visible: true, data,
});

// Áreas interativas → objetos type:"area" (coordenadas em PIXELS), formato do
// conference.tmj. Preenchem o interior da sala correspondente.
let objId = 1;
const areaObjects = [];
for (const a of areas) {
  const r = rooms.find((x) => x.key === a.room);
  const px = (r.x0 + 1) * 32;
  const py = (r.y0 + 1) * 32;
  const pw = (r.x1 - r.x0 - 1) * 32;
  const ph = (r.y1 - r.y0 - 1) * 32;
  const props = [];
  if (a.jitsi) {
    props.push({ name: "jitsiRoom", type: "string", value: a.jitsi });
    props.push({ name: "jitsiTrigger", type: "string", value: "onaction" });
    props.push({ name: "jitsiTriggerMessage", type: "string", value: "Aperte ESPAÇO para entrar na videochamada" });
  }
  if (a.silent) props.push({ name: "silent", type: "bool", value: true });
  areaObjects.push({
    id: objId++, name: a.room, type: "area",
    x: px, y: py, width: pw, height: ph, rotation: 0, visible: true,
    properties: props,
  });
}

const map = {
  compressionlevel: -1,
  width: W, height: H, tilewidth: 32, tileheight: 32,
  infinite: false, orientation: "orthogonal", renderorder: "right-down",
  type: "map",
  version: office.version ?? "1.10",
  tiledversion: office.tiledversion ?? "1.11.0",
  nextlayerid: 20, nextobjectid: objId,
  tilesets: office.tilesets,
  // ORDEM IMPORTA: start/collisions vão no FUNDO (como no office.tmj) — a colisão
  // vem da prop collides=true do tileset, não do desenho; assim os tiles de zona
  // ("BLOCK"/"START") ficam cobertos por floor/walls/furniture e não aparecem.
  layers: [
    tileLayer("start", start, 5),
    tileLayer("collisions", collide, 4),
    tileLayer("floor", floor, 1),
    tileLayer("walls", walls, 2),
    tileLayer("furniture", furniture, 3),
    { id: 6, name: "areas", type: "objectgroup", visible: true, opacity: 1, x: 0, y: 0, draworder: "topdown", objects: areaObjects },
    { id: 7, name: "floorLayer", type: "objectgroup", visible: true, opacity: 1, x: 0, y: 0, draworder: "topdown", objects: [] },
  ],
  properties: [
    { name: "mapName", type: "string", value: "Escritório Alxan" },
    { name: "mapDescription", type: "string", value: "Escritório virtual da Alxan" },
    { name: "script", type: "string", value: "src/main.ts" },
    { name: "mapCopyright", type: "string", value: "Alxan · tilesets WorkAdventure CC-BY-SA 3.0" },
  ],
};

writeFileSync(join(ROOT, "alxan.tmj"), JSON.stringify(map, null, 1));

const nWalls = walls.filter((v) => v > 0).length;
const nFloor = floor.filter((v) => v > 0).length;
const nFurn = furniture.filter((v) => v > 0).length;
console.log(`alxan.tmj gerado: ${W}x${H} tiles`);
console.log(`  salas: ${rooms.filter((r) => !r.corridor).length} + corredor | portas: ${doors.length}`);
console.log(`  piso: ${nFloor} | paredes: ${nWalls} | móveis: ${nFurn} tiles`);
console.log(`  zonas: ${areas.filter((a) => a.jitsi).length} JITSI + ${areas.filter((a) => a.silent).length} SILENT`);
console.log(`  spawn: (${spawn.x}, ${spawn.y})`);
