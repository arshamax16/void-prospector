// sector.js — the Veil Reach: every world, derelict and anomaly worth reaching.
// One fixed seed, so the sector layout is identical on every load.
import { mulberry32, range } from "./rng.js";

export const SECTOR_SEED = 20261204;
export const SECTOR_RADIUS = 1500;

const FIRST_NAMES = [
  "Ember Cinder", "Verdant Mire", "Glace Hollow", "Rust Dune",
  "Shroud Veil", "Pale Choir", "Ashen Maw", "Tideglass",
];
const FLAVOUR = {
  lava: [
    "Rivers of molten glass cut the basalt plains. The heat sings through the hull.",
    "A volcano the size of a continent is mid-eruption. The crew names it the Choir.",
  ],
  swamp: [
    "Bioluminescent marshes stretch to every horizon. Something here photosynthesises in the dark.",
    "Spore clouds drift over black water. The air analysers keep arguing with each other.",
  ],
  ice: [
    "Glaciers the colour of old bone. Beneath the ice, the sonar hears hollow rooms.",
    "A frozen ocean, cracked like a dropped plate. Warm water steams from the cracks.",
  ],
  desert: [
    "Dunes of iron rust, red as a wound. Ancient riverbeds braid across the flats.",
    "Wind-carved arches stand like a ruined cathedral. The sand is full of glass beads.",
  ],
  gas: [
    "Storm bands wider than moons. Lightning walks the cloud decks in slow motion.",
    "The upper atmosphere tastes of ammonia and old thunder. Something huge moves below.",
  ],
  derelict: [
    "A generation ship, dark for two centuries. Her log ends mid-sentence. Her vaults do not.",
    "Hull plates stencilled in a dead language. The reactor is cold; the cargo is not.",
  ],
  beacon: [
    "THE LOST BEACON. It has been calling for ninety years in a voice no one built.",
    "A signal older than the Relay, patient as stone. Answering it is the whole job.",
  ],
  relay: [
    "Tessell Relay — home base, fuel depot, outfitter. The only warm light for a hundred parsecs.",
    "The relay's docking arms wave you in like an old friend who charges for fuel.",
  ],
};

// kind -> [palette base, accent, survey yield {ore, data, credits}, risk text]
const KIND_STATS = {
  lava:    { color: 0xd94f1e, accent: 0xffb347, ore: 46, data: 18, credits: 30, size: 46 },
  swamp:   { color: 0x2e8b57, accent: 0x9dff6e, ore: 22, data: 44, credits: 26, size: 52 },
  ice:     { color: 0x9fd8ef, accent: 0xffffff, ore: 30, data: 34, credits: 24, size: 48 },
  desert:  { color: 0xc2703a, accent: 0xffd27a, ore: 38, data: 22, credits: 28, size: 54 },
  gas:     { color: 0x7a6fd0, accent: 0xc9b8ff, ore: 14, data: 52, credits: 34, size: 78 },
  derelict:{ color: 0x5a6478, accent: 0xff6e6e, ore: 20, data: 40, credits: 64, size: 26 },
  beacon:  { color: 0xffd27a, accent: 0xfff3c4, ore: 0,  data: 90, credits: 80, size: 18 },
  relay:   { color: 0x3f6fb5, accent: 0x8fd0ff, ore: 0,  data: 0,  credits: 0,  size: 30 },
};

export function buildSector() {
  const rand = mulberry32(SECTOR_SEED);
  const kinds = ["lava", "swamp", "ice", "desert", "gas"];
  const sites = [];

  // Home base at the centre.
  sites.push(makeSite("relay", "Tessell Relay", 0, 0, rand));

  // Five planets on a wide ring, each in its own wedge so they never overlap.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + range(rand, -0.25, 0.25);
    const dist = range(rand, 620, 980);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    sites.push(makeSite(kinds[i], FIRST_NAMES[i], x, z, rand));
  }

  // Derelict far out on one side, the Lost Beacon far out on the other.
  const dAngle = range(rand, 0.3, 0.9);
  sites.push(makeSite("derelict", "Derelict Marrow", Math.cos(dAngle) * 1280, Math.sin(dAngle) * 1280, rand));
  const bAngle = dAngle + Math.PI + range(rand, -0.4, 0.4);
  sites.push(makeSite("beacon", "The Lost Beacon", Math.cos(bAngle) * 1320, Math.sin(bAngle) * 1320, rand));

  // Asteroid belt: a ring between the planets and the deep sites.
  const belt = [];
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2;
    const r = range(rand, 1080, 1180);
    belt.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      y: range(rand, -30, 30),
      size: range(rand, 3, 11),
      spin: range(rand, 0.2, 1.4),
      phase: rand() * Math.PI * 2,
    });
  }

  // Solar flare schedule: the sun flares every ~26s for ~6s.
  return { sites, belt, flarePeriod: 26, flareLength: 6, seed: SECTOR_SEED };
}

function makeSite(kind, name, x, z, rand) {
  const stats = KIND_STATS[kind];
  const flavour = FLAVOUR[kind][Math.floor(rand() * FLAVOUR[kind].length)];
  return {
    id: kind + "-" + name.toLowerCase().replace(/[^a-z]+/g, "-"),
    kind, name, x, z,
    y: kind === "relay" ? 0 : range(rand, -14, 14),
    size: stats.size,
    color: stats.color,
    accent: stats.accent,
    ore: stats.ore, data: stats.data, credits: stats.credits,
    flavour,
    scanned: false,
    surveyed: false,
    orbitAngle: rand() * Math.PI * 2,
    orbitSpeed: range(rand, 0.008, 0.02) * (rand() > 0.5 ? 1 : -1),
    moons: kind === "gas" ? 2 : (kind === "lava" ? 1 : 0),
  };
}

export function siteKindLabel(kind) {
  return {
    relay: "Home Relay",
    lava: "Lava World", swamp: "Swamp World", ice: "Ice World",
    desert: "Desert World", gas: "Gas Giant",
    derelict: "Derelict Ship", beacon: "Anomaly — Lost Beacon",
  }[kind] || kind;
}
