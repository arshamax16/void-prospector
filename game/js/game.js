// game.js — the rules of Void Prospector: resources, scanning, surveying,
// hazards (belt, flares, storm), the relay outfitter, and the win/lose arc.
import { buildSector, siteKindLabel } from "./sector.js";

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
];

export class GameState {
  constructor() {
    this.sector = buildSector();
    this.reset();
  }

  reset() {
    this.fuel = 100; this.maxFuel = 100;
    this.hull = 100; this.maxHull = 100;
    this.credits = 40; this.ore = 0; this.data = 0;
    this.elapsed = 0;
    this.upgrades = { tank: 0, scanner: 0, engine: 0, plating: 0 };
    this.enginePower = 1;
    this.surveyedCount = 0;
    this.totalSites = this.sector.sites.filter((s) => s.kind !== "relay").length;
    this.phase = "title"; // title | playing | paused | upgrade | won | lost
    this.surveying = null; // {site, progress}
    this.flareTimer = 0;
    this.flareActive = false;
    this.stormAngle = 0.6;
    this.stormPos = { x: 500, z: 500 };
    this.lowFuelWarned = false;
    this.lowHullWarned = false;
    for (const s of this.sector.sites) { s.scanned = false; s.surveyed = false; }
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

  startSurvey(site) {
    if (this.phase !== "playing" || site.surveyed || site.kind === "relay") return false;
    if (this.fuel < SURVEY_FUEL_COST) return false;
    this.surveying = { site, progress: 0 };
    return true;
  }

  // Advance an in-progress survey. Returns the finished site, or null.
  tickSurvey(dt) {
    if (!this.surveying) return null;
    this.surveying.progress += dt / SURVEY_TIME;
    if (this.surveying.progress < 1) return null;
    const site = this.surveying.site;
    this.surveying = null;
    this.fuel = Math.max(0, this.fuel - SURVEY_FUEL_COST);
    site.surveyed = true;
    this.surveyedCount++;
    this.ore += site.ore;
    this.data += site.data;
    this.credits += site.credits;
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

  // Hazards tick once per frame. Returns an array of event strings for the log/toast.
  tickHazards(dt, shipPos, shipSpeed, sounds) {
    const events = [];
    this.elapsed += dt;

    // Solar flare cycle.
    this.flareTimer += dt;
    const inCycle = this.flareTimer % this.sector.flarePeriod;
    const wasActive = this.flareActive;
    this.flareActive = inCycle < this.sector.flareLength;
    if (this.flareActive && !wasActive) {
      events.push({ type: "flare-start" });
    }
    if (this.flareActive) {
      const dSun = Math.hypot(shipPos.x + 900, shipPos.z + 700);
      if (dSun < 420) {
        // Flare burn is capped so a healthy ship survives a pass through
        // the zone (Rust Dune itself sits inside it); plating cuts it
        // further, so the upgrade actually matters.
        const plating = this.upgrades.plating || 0;
        const dps = Math.max(1.5, 3.5 * (1 - 0.15 * plating));
        this.hull = Math.max(0, this.hull - dps * dt);
        if (!this.lowHullWarned || true) events.push({ type: "flare-burn" });
      }
    }

    // Void storm drifts slowly around the sector and saps fuel.
    this.stormAngle += dt * 0.02;
    this.stormPos.x = Math.cos(this.stormAngle) * 700;
    this.stormPos.z = Math.sin(this.stormAngle * 1.3) * 700;
    const dStorm = Math.hypot(shipPos.x - this.stormPos.x, shipPos.z - this.stormPos.z);
    if (dStorm < 190) {
      this.fuel = Math.max(0, this.fuel - 3.5 * dt);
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
      " / " + this.totalSites + "</b> · Mission time <b>" + fmtTime(this.elapsed) +
      "</b><br>Final score <b>" + Math.floor(this.score()) + "</b>";
  }
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
}

export { siteKindLabel };
