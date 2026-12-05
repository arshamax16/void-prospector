// game.js — the rules of Void Prospector: resources, scanning, surveying,
// landing, trading, warping, missions, hazards (belt, flares, storm), the
// relay outfitter, and the win/lose arc across three sectors.
import { buildSectors, TRADE_PRICES, siteKindLabel } from "./sector.js";

export const SCAN_RANGE_BASE = 300;
export const SURVEY_RANGE = 95;
export const SURVEY_TIME = 2.4;
export const SURVEY_FUEL_COST = 5;

export const UPGRADE_DEFS = [
  {
    key: "tank", name: "Extended Tanks", max: 3,
    desc: "+50 max fuel per level. Fly further between refuels.",
    cost: (lv) => 40 + lv * 30,
    apply: (s) => { s.maxFuel += 50; },
  },
  {
    key: "scanner", name: "Long-Range Scanner", max: 3,
    desc: "+90 scan range per level. Learn worlds from further away.",
    cost: (lv) => 35 + lv * 25,
    apply: () => {},
  },
  {
    key: "engine", name: "Ion Drive Mk II", max: 2,
    desc: "+25% thrust and top speed per level. Outrun the storm.",
    cost: (lv) => 55 + lv * 45,
    apply: (s) => { s.enginePower = 1 + 0.25 * (s.upgrades.engine || 0); },
  },
  {
    key: "plating", name: "Ablative Plating", max: 3,
    desc: "+30 max hull per level. Rocks and flares hurt less.",
    cost: (lv) => 30 + lv * 25,
    apply: (s) => { s.maxHull += 30; },
  },
  {
    key: "shield", name: "Aegis Shield Array", max: 3,
    desc: "Storms drain 25% less fuel and flares burn 20% less hull per level.",
    cost: (lv) => 45 + lv * 35,
    apply: () => {},
  },
  {
    key: "cargo", name: "Deep Cargo Hold", max: 2,
    desc: "+50% ore and data sale prices per level. Sell far, sell dear.",
    cost: (lv) => 50 + lv * 40,
    apply: () => {},
  },
  {
    key: "warp", name: "Warp Drive", max: 2,
    desc: "Lv 1 unlocks the warp gates. Lv 2 halves the fuel a warp costs.",
    cost: (lv) => 60 + lv * 60,
    apply: () => {},
  },
  {
    key: "mining", name: "Mining Laser Array", max: 3,
    desc: "+25% ore from every survey per level. The rock pays better.",
    cost: (lv) => 35 + lv * 30,
    apply: () => {},
  },
];

export class GameState {
  constructor() {
    this.sectors = buildSectors();
    this.sectorIndex = 0;
    this.reset();
  }

  // The sector the Kestrel is flying in right now.
  get sector() { return this.sectors[this.sectorIndex]; }

  get scannedCount() {
    let n = 0;
    for (const sec of this.sectors) for (const s of sec.sites) if (s.scanned) n++;
    return n;
  }

  get upgradesOwned() {
    return Object.values(this.upgrades).filter((lv) => lv > 0).length;
  }

  reset() {
    this.fuel = 100; this.maxFuel = 100;
    this.hull = 100; this.maxHull = 100;
    this.credits = 40; this.ore = 0; this.data = 0;
    this.elapsed = 0;
    this.upgrades = { tank: 0, scanner: 0, engine: 0, plating: 0, shield: 0, cargo: 0, warp: 0, mining: 0 };
    this.enginePower = 1;
    this.surveyedCount = 0;
    this.totalSites = 0;
    for (const sec of this.sectors) {
      this.totalSites += sec.sites.filter((s) => s.kind !== "relay" && s.kind !== "gate").length;
    }
    this.phase = "title"; // title | playing | paused | upgrade | won | lost
    this.surveying = null; // {site, progress, landed}
    this.flareTimer = 0;
    this.flareActive = false;
    this.stormAngle = 0.6;
    this.stormPos = { x: 500, z: 500 };
    this.lowFuelWarned = false;
    this.lowHullWarned = false;
    // Mission ledger: contracts, trading, landings, encounters.
    this.missionsDone = {};
    this.missionRewards = 0;
    this.trades = 0;
    this.landings = 0;
    this.derelictsSurveyed = 0;
    this.beaconSurveyed = false;
    this.vaultSurveyed = false;
    this.stormRides = 0;
    this.flareSurvived = false;
    this.sectorsVisited = [0];
    this.encounteredDerelicts = {};
    for (const sec of this.sectors) {
      for (const s of sec.sites) { s.scanned = false; s.surveyed = false; }
    }
  }

  get scanRange() { return SCAN_RANGE_BASE + 90 * (this.upgrades.scanner || 0); }

  nearestSite(x, z, maxDist) {
    let best = null, bestD = maxDist;
    for (const s of this.sector.sites) {
      const d = Math.hypot(s.x - x, s.z - z) - s.size;
      if (d < bestD) { best = s; bestD = d; }
    }
    return best ? { site: best, dist: bestD } : null;
  }

  scan(site) {
    if (this.phase !== "playing" || site.scanned || site.kind === "relay") return null;
    site.scanned = true;
    return site;
  }

  // Landable worlds (lava, swamp, ice, desert) are surveyed from the
  // surface: the Kestrel lands, and a landing pays a 20% yield bonus.
  static isLandable(kind) {
    return kind === "lava" || kind === "swamp" || kind === "ice" || kind === "desert";
  }

  startSurvey(site) {
    if (this.phase !== "playing" || site.surveyed || site.kind === "relay" || site.kind === "gate") return false;
    if (this.fuel < SURVEY_FUEL_COST) return false;
    this.surveying = { site, progress: 0, landed: GameState.isLandable(site.kind) };
    return true;
  }

  // Advance an in-progress survey. Returns the finished site, or null.
  tickSurvey(dt) {
    if (!this.surveying) return null;
    this.surveying.progress += dt / SURVEY_TIME;
    if (this.surveying.progress < 1) return null;
    const survey = this.surveying;
    const site = survey.site;
    this.surveying = null;
    this.fuel = Math.max(0, this.fuel - SURVEY_FUEL_COST);
    site.surveyed = true;
    this.surveyedCount++;
    // Mining lasers raise the ore cut; a landing pays a 20% bonus on all three.
    const oreGain = Math.round(site.ore * (1 + 0.25 * (this.upgrades.mining || 0)) * (survey.landed ? 1.2 : 1));
    const dataGain = Math.round(site.data * (survey.landed ? 1.2 : 1));
    const creditGain = Math.round(site.credits * (survey.landed ? 1.2 : 1));
    if (survey.landed) this.landings++;
    if (site.kind === "derelict") this.derelictsSurveyed++;
    if (site.kind === "beacon") this.beaconSurveyed = true;
    if (site.kind === "vault") this.vaultSurveyed = true;
    this.ore += oreGain;
    this.data += dataGain;
    this.credits += creditGain;
    site.lastYield = { ore: oreGain, data: dataGain, credits: creditGain, landed: survey.landed };
    return site;
  }

  cancelSurvey() { this.surveying = null; }

  buyUpgrade(def) {
    const level = this.upgrades[def.key] || 0;
    if (level >= def.max) return false;
    const cost = def.cost(level);
    if (this.credits < cost) return false;
    this.credits -= cost;
    this.upgrades[def.key] = level + 1;
    def.apply(this);
    return true;
  }

  // Warp through the current sector's gate to the next sector. Needs the
  // Warp Drive (Lv 1); Lv 2 halves the fuel cost. Returns a result object.
  tryWarp() {
    if ((this.upgrades.warp || 0) < 1) return { ok: false, reason: "The gates need a Warp Drive — buy one at a relay outfitter." };
    const cost = (this.upgrades.warp || 0) >= 2 ? 5 : 10;
    if (this.fuel < cost) return { ok: false, reason: "Not enough fuel to warp (" + cost + " needed)." };
    this.fuel -= cost;
    this.sectorIndex = (this.sectorIndex + 1) % this.sectors.length;
    if (!this.sectorsVisited.includes(this.sectorIndex)) this.sectorsVisited.push(this.sectorIndex);
    return { ok: true, sector: this.sector, cost };
  }

  // Sell ore or data at a relay. Prices rise the further out you fly,
  // and the Deep Cargo Hold raises them further. Each sale is one trade.
  tradePrice(kind) {
    const base = TRADE_PRICES[this.sectorIndex][kind];
    return base * (1 + 0.5 * (this.upgrades.cargo || 0));
  }

  sellOre(amount) {
    const n = Math.min(amount, this.ore);
    if (n <= 0) return 0;
    const gain = Math.floor(n * this.tradePrice("ore"));
    this.ore -= n;
    this.credits += gain;
    this.trades++;
    return gain;
  }

  sellData(amount) {
    const n = Math.min(amount, this.data);
    if (n <= 0) return 0;
    const gain = Math.floor(n * this.tradePrice("data"));
    this.data -= n;
    this.credits += gain;
    this.trades++;
    return gain;
  }

  // Hazards tick once per frame. Returns an array of event strings for the log/toast.
  tickHazards(dt, shipPos, shipSpeed, sounds) {
    const events = [];
    this.elapsed += dt;

    // Solar flare cycle, around THIS sector's sun.
    this.flareTimer += dt;
    const inCycle = this.flareTimer % this.sector.flarePeriod;
    const wasActive = this.flareActive;
    this.flareActive = inCycle < this.sector.flareLength;
    if (this.flareActive && !wasActive) {
      events.push({ type: "flare-start" });
    }
    if (this.flareActive) {
      const dSun = Math.hypot(shipPos.x - this.sector.sun.x, shipPos.z - this.sector.sun.z);
      if (dSun < 420) {
        // Flare burn is capped so a healthy ship survives a pass through
        // the zone (Rust Dune itself sits inside it); plating and the
        // shield array cut it further, so the upgrades actually matter.
        const plating = this.upgrades.plating || 0;
        const shield = this.upgrades.shield || 0;
        const dps = Math.max(1.5, 3.5 * (1 - 0.15 * plating) * (1 - 0.2 * shield));
        this.hull = Math.max(0, this.hull - dps * dt);
        if (this.hull > 0) this.flareSurvived = true;
        if (!this.lowHullWarned || true) events.push({ type: "flare-burn" });
      }
    }

    // Void storm drifts slowly around the sector and saps fuel.
    this.stormAngle += dt * 0.02;
    this.stormPos.x = this.sector.cx + Math.cos(this.stormAngle) * 700;
    this.stormPos.z = this.sector.cz + Math.sin(this.stormAngle * 1.3) * 700;
    const dStorm = Math.hypot(shipPos.x - this.stormPos.x, shipPos.z - this.stormPos.z);
    if (dStorm < 190) {
      const shield = this.upgrades.shield || 0;
      this.fuel = Math.max(0, this.fuel - 3.5 * (1 - 0.25 * shield) * dt);
      this.stormRides++;
      events.push({ type: "storm" });
    }

    // Asteroid belt collisions.
    for (const rock of this.sector.belt) {
      const dx = shipPos.x - rock.x, dz = shipPos.z - rock.z;
      const d = Math.hypot(dx, dz);
      if (d < rock.size + 7 && shipSpeed > 4) {
        const push = 26;
        shipPos.x += (dx / (d || 1)) * push;
        shipPos.z += (dz / (d || 1)) * push;
        // Plating absorbs part of a rock strike (min 3 damage).
        const rockDmg = Math.max(3, 7 - (this.upgrades.plating || 0));
        this.hull = Math.max(0, this.hull - rockDmg);
        events.push({ type: "rock-hit", dmg: rockDmg });
        break; // one hit per frame at most
      }
    }

    // Warnings.
    if (this.fuel < 20 && !this.lowFuelWarned) {
      this.lowFuelWarned = true;
      events.push({ type: "low-fuel" });
    } else if (this.fuel > 30) {
      this.lowFuelWarned = false;
    }
    if (this.hull < 30 && !this.lowHullWarned) {
      this.lowHullWarned = true;
      events.push({ type: "low-hull" });
    } else if (this.hull > 40) {
      this.lowHullWarned = false;
    }

    // Lose conditions.
    if (this.hull <= 0) this.phase = "lost";
    if (this.fuel <= 0 && shipSpeed < 2) {
      // Stranded: rescue costs 25 credits, or the run ends.
      if (this.credits >= 25) {
        this.credits -= 25;
        this.fuel = 30;
        events.push({ type: "rescue" });
      } else {
        this.phase = "lost";
      }
    }
    // Win: every non-relay site surveyed.
    if (this.surveyedCount >= this.totalSites && this.phase === "playing") {
      this.phase = "won";
    }
    return events;
  }

  // Docked refuel, charged only while the player HOLDS R near the Relay:
  // 12 fuel/s, 1 credit per 6 fuel; free trickle if broke.
  refuelTick(dt, nearRelay) {
    if (!nearRelay || this.phase !== "playing") return 0;
    let rate = 12;
    let gained = Math.min(rate * dt, this.maxFuel - this.fuel);
    if (gained <= 0) return 0;
    const cost = gained / 6;
    if (this.credits >= cost) {
      this.credits -= cost;
      this.fuel += gained;
      return gained;
    }
    const free = Math.min(2 * dt, this.maxFuel - this.fuel);
    this.fuel += free;
    return free;
  }

  // Repairs run ONLY while the outfitter screen is open (docked): the
  // player sees the credits tick in the outfitter, so it is never a
  // silent charge for merely flying past the Relay.
  repairTick(dt, nearRelay) {
    if (!nearRelay || this.phase !== "upgrade") return 0;
    const missing = this.maxHull - this.hull;
    if (missing <= 0) return 0;
    const fixed = Math.min(6 * dt, missing);
    const cost = fixed / 4;
    if (this.credits < cost) return 0;
    this.credits -= cost;
    this.hull += fixed;
    return fixed;
  }

  score() {
    const timeBonus = Math.max(0, 1200 - Math.floor(this.elapsed) * 2);
    return this.credits + this.data * 25 + this.ore * 5 + timeBonus;
  }

  endStatsHtml() {
    return "Credits <b>" + Math.floor(this.credits) + "</b> · Ore <b>" + this.ore +
      "</b> · Data <b>" + this.data + "</b><br>Atlas <b>" + this.surveyedCount +
      " / " + this.totalSites + "</b> · Sectors <b>" + this.sectorsVisited.length +
      " / 3</b> · Missions <b>" + Object.keys(this.missionsDone).length +
      " / 18</b><br>Landings <b>" + this.landings + "</b> · Trades <b>" + this.trades +
      "</b> · Mission time <b>" + fmtTime(this.elapsed) +
      "</b><br>Final score <b>" + Math.floor(this.score()) + "</b>";
  }
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
}

export { siteKindLabel };
