// main.js — boots Void Prospector: input, the frame loop, click-to-fly,
// scan/survey keys, and the playtest hooks the screenshot run uses.
import * as THREE from "three";
import { buildWorld, resizeRenderer } from "./world.js";
import { buildShipMesh, Ship, updateCamera } from "./ship.js";
import { GameState, UPGRADE_DEFS, SURVEY_RANGE, SURVEY_FUEL_COST } from "./game.js";
import { Hud } from "./hud.js";
import { SoundBank } from "./audio.js";

const state = new GameState();
const world = buildWorld(state.sector);
const hud = new Hud();
const sounds = new SoundBank();

const shipMesh = buildShipMesh();
world.scene.add(shipMesh);
const ship = new Ship(shipMesh);

const keys = {};
let targetSite = null; // currently selected site (target panel)
let lastFrame = performance.now();
let surveyTickSound = 0;
let flareToastAt = 0;
let refuelToasted = false;

// ---------- input ----------
window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (state.phase === "playing") {
    if (e.code === "KeyE") tryScan();
    if (e.code === "KeyF") trySurvey();
    if (e.code === "KeyB") tryDock();
    if (e.code === "KeyP" || e.code === "Escape") pauseGame();
  } else if (state.phase === "paused" && (e.code === "KeyP" || e.code === "Escape")) {
    resumeGame();
  }
  if (e.code === "KeyM") {
    const muted = sounds.toggleMute();
    hud.toast(muted ? "Sound off" : "Sound on");
  }
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
window.addEventListener("resize", () => resizeRenderer(world));

// Click a world to set course; click empty space to cancel autopilot.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
world.renderer.domElement.addEventListener("pointerdown", (e) => {
  if (state.phase !== "playing") return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, world.camera);
  const groups = state.sector.sites.map((s) => world.siteMeshes.get(s.id)).filter(Boolean);
  // Ignore label sprites: the giant "TESSELL RELAY" text sprite used to
  // win the raycast and swallow clicks meant for planets behind it.
  const hits = raycaster.intersectObjects(groups, true).filter((h) => !h.object.isSprite);
  if (hits.length > 0) {
    const found = pickSiteFromHit(hits[0]);
    if (found) {
      targetSite = found;
      if (found.kind === "relay") {
        ship.setCourse(found);
        hud.toast("Course set: Tessell Relay — dock to refuel and outfit");
      } else {
        ship.setCourse(found);
        hud.toast("Course set: " + found.name);
        sounds.blip(990, 0.12, "sine", 0.08);
      }
      return;
    }
  }
  ship.autopilot = null;
  ship.autopilotTarget = null;
  ship.autopilotWaypoint = null;
});

function pickSiteFromHit(hit) {
  // Walk up from the hit object until we reach a site group.
  let obj = hit.object;
  while (obj) {
    for (const s of state.sector.sites) {
      if (world.siteMeshes.get(s.id) === obj) return s;
    }
    obj = obj.parent;
  }
  return null;
}

function nearestToShip() {
  return state.nearestSite(ship.pos.x, ship.pos.z, 1e9);
}

function tryScan() {
  const near = nearestToShip();
  if (!near) return;
  const site = near.site;
  if (site.kind === "relay") { hud.toast("The Relay needs no scan — dock and outfit."); return; }
  if (site.surveyed) { hud.toast(site.name + " already surveyed."); return; }
  if (near.dist > state.scanRange) {
    hud.toast("Out of scanner range — " + Math.round(near.dist) + " SU away (range " + state.scanRange + ")");
    return;
  }
  state.scan(site);
  sounds.scanPing();
  hud.log("<b>Scanned " + site.name + ".</b> " + site.flavour, false, state.elapsed);
  hud.toast("Scan complete: " + site.name + " — worth +" + site.ore + " ore, +" + site.data + " data, +" + site.credits + " cr");
}

function trySurvey() {
  const near = nearestToShip();
  if (!near) return;
  const site = near.site;
  if (site.kind === "relay") { tryDock(); return; }
  if (site.surveyed) { hud.toast(site.name + " already surveyed."); return; }
  if (near.dist > SURVEY_RANGE) {
    hud.toast("Too far to survey — close to within " + SURVEY_RANGE + " SU of " + site.name);
    return;
  }
  if (state.fuel < SURVEY_FUEL_COST) {
    hud.toast("Not enough fuel to run the survey (" + SURVEY_FUEL_COST + " needed)");
    return;
  }
  if (state.startSurvey(site)) {
    sounds.surveyTick();
    hud.setSurveyProgress(0, "SURVEYING " + site.name.toUpperCase() + "…");
  }
}

function tryDock() {
  const near = nearestToShip();
  if (!near || near.site.kind !== "relay" || near.dist > 120) {
    hud.toast("Dock at Tessell Relay to refuel and buy upgrades");
    return;
  }
  state.phase = "upgrade";
  sounds.coin();
  targetSite = near.site;
  hud.updateTarget(near.site, near.dist, false, false,
    () => ship.setCourse(near.site), () => {}, () => {});
  const refreshUpgrades = () => hud.showUpgrades(state, UPGRADE_DEFS, (def) => {
    if (state.buyUpgrade(def)) {
      sounds.coin();
      hud.toast(def.name + " installed");
      refreshUpgrades();
    } else {
      hud.toast("Cannot buy that right now");
    }
  }, closeDock);
  refreshUpgrades();
}

function closeDock() {
  hud.hideUpgrades();
  if (state.phase === "upgrade") state.phase = "playing";
}

function pauseGame() {
  if (state.phase !== "playing") return;
  state.phase = "paused";
  hud.showPause();
}

function resumeGame() {
  if (state.phase !== "paused") return;
  state.phase = "playing";
  hud.hidePause();
}

function startGame() {
  sounds.ensure();
  state.phase = "playing";
  hud.hideTitle();
  hud.show();
  hud.log("<b>Launch.</b> The Kestrel clears Tessell Relay and the Veil Reach opens up — seven sites to chart, one beacon to find.", true, 0);
  hud.log("Fuel <b>100</b> · Hull <b>100</b> · Credits <b>40</b>. First stop: scan the nearest world.", false, 0);
  hud.toast("Fly with W A S D — or click a world to autopilot there");
}

function endGame(won) {
  hud.setSurveyProgress(null);
  sounds.setEngine(false, 0);
  if (won) {
    sounds.discovery();
    hud.showEnd(true, "SECTOR CHARTED", "Every world surveyed, the Lost Beacon answered. Captain Voss brings the atlas home — the Veil Reach is on the charts now, and the Kestrel's name is on every page of it.", state.endStatsHtml(), restartGame);
  } else {
    sounds.alarm();
    hud.showEnd(false, "MISSION LOST", "The Kestrel is dark and drifting. The Relay logs one last line: a good prospector knows when the void wins. Fly again — the Reach is still out there.", state.endStatsHtml(), restartGame);
  }
}

function restartGame() {
  hud.hideEnd();
  hud.clearLog();
  state.reset();
  ship.pos.set(90, 0, 60);
  ship.vel.set(0, 0, 0);
  ship.heading = Math.PI * 0.75;
  ship.stop();
  targetSite = null;
  state.phase = "playing";
  hud.show();
  hud.log("<b>Launch.</b> The Kestrel clears Tessell Relay and the Veil Reach opens up — seven sites to chart, one beacon to find.", true, 0);
}

document.getElementById("launch-btn").addEventListener("click", startGame);
document.getElementById("again-btn").addEventListener("click", restartGame);

// ---------- frame loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;

  // Ambient motion: planets drift on their orbits, the storm wanders.
  for (const site of state.sector.sites) {
    const g = world.siteMeshes.get(site.id);
    if (g && site.kind !== "relay") {
      g.rotation.y += dt * 0.05;
    }
  }
  for (const o of world.orbiters) {
    o.mesh.position.set(
      Math.cos(t * o.speed + o.phase) * o.radius, o.y,
      Math.sin(t * o.speed + o.phase) * o.radius
    );
  }
  world.storm.position.set(state.stormPos.x, 10 + Math.sin(t * 0.5) * 12, state.stormPos.z);
  world.sunGlow.material.opacity = 0.85 + Math.sin(t * 1.4) * 0.1;
  world.shipLight.position.set(ship.pos.x, 50, ship.pos.z);

  if (state.phase === "playing") {
    const input = {
      thrust: keys["KeyW"] || keys["ArrowUp"],
      turn: (keys["KeyA"] || keys["ArrowLeft"] ? 1 : 0) - (keys["KeyD"] || keys["ArrowRight"] ? 1 : 0),
      brake: keys["KeyS"] || keys["ArrowDown"] || keys["Space"],
    };
    const burn = ship.update(dt, input, state.upgrades);
    state.fuel = Math.max(0, state.fuel - burn);
    sounds.setEngine(ship.thrusting, ship.speed / 95);

    // Survey progress: drifting out of range abandons the survey.
    if (state.surveying) {
      const sSite = state.surveying.site;
      const sDist = Math.hypot(sSite.x - ship.pos.x, sSite.z - ship.pos.z) - sSite.size;
      if (sDist > SURVEY_RANGE + 40) {
        state.cancelSurvey();
        hud.setSurveyProgress(null);
        hud.toast("Survey abandoned — you left " + sSite.name);
      }
    }
    if (state.surveying) {
      const done = state.tickSurvey(dt);
      surveyTickSound += dt;
      if (surveyTickSound > 0.4) { surveyTickSound = 0; sounds.surveyTick(); }
      if (done) {
        sounds.discovery();
        hud.setSurveyProgress(null);
        hud.log("<b>Surveyed " + done.name + ".</b> " + done.flavour +
          " Yield: +" + done.ore + " ore, +" + done.data + " data, +" + done.credits + " cr.",
          true, state.elapsed);
        hud.toast("✓ " + done.name + " surveyed — Atlas " + state.surveyedCount + " / " + state.totalSites);
        if (done.kind === "beacon") {
          hud.log("<b>THE LOST BEACON ANSWERS.</b> Ninety years of calling, and it was waiting for a survey ship with a working ear.", true, state.elapsed);
        }
      } else {
        hud.setSurveyProgress(state.surveying.progress, "SURVEYING " + state.surveying.site.name.toUpperCase() + "…");
      }
    }

    // Hazards, refuel, repair.
    const events = state.tickHazards(dt, ship.pos, ship.speed, sounds);
    for (const ev of events) {
      if (ev.type === "flare-start") {
        hud.toast("⚠ SOLAR FLARE — keep clear of the sun!", 4200);
        sounds.alarm();
      } else if (ev.type === "flare-burn") {
        if (now - flareToastAt > 3000) {
          flareToastAt = now;
          hud.toast("⚠ FLARE BURN — hull taking damage!", 2000);
        }
      } else if (ev.type === "rock-hit") {
        sounds.thud();
        hud.toast("Asteroid strike! Hull -" + (ev.dmg ?? 7));
        ship.vel.multiplyScalar(-0.4);
      } else if (ev.type === "storm") {
        hud.toast("Void storm — fuel draining!", 1500);
      } else if (ev.type === "low-fuel") {
        hud.toast("⚠ LOW FUEL — dock at Tessell Relay", 4000);
        sounds.alarm();
      } else if (ev.type === "low-hull") {
        hud.toast("⚠ HULL CRITICAL — dock for repairs", 4000);
        sounds.alarm();
      } else if (ev.type === "rescue") {
        hud.toast("Stranded! Relay rescue tug towed you back — 25 cr", 4500);
        hud.log("Ran dry. The Relay tug towed the Kestrel home for <b>25 cr</b>.", false, state.elapsed);
      }
    }
    const near = nearestToShip();
    const nearRelay = near && near.site.kind === "relay" && near.dist < 120;
    // Refuel ONLY while the player holds R near the Relay: merely flying
    // past it (or setting course to it) must never cost credits.
    if (nearRelay && keys["KeyR"]) {
      const gained = state.refuelTick(dt, true);
      if (gained > 0 && !refuelToasted) {
        refuelToasted = true;
        hud.toast("Refuelling — 1 cr per 6 fuel (hold R)");
      }
      if (state.fuel >= state.maxFuel && refuelToasted) {
        refuelToasted = false;
        hud.toast("Tanks full");
      }
    } else {
      refuelToasted = false;
    }

    // Flare ring visibility.
    world.flareRing.material.opacity = state.flareActive ? 0.55 + Math.sin(t * 8) * 0.2 : 0;
    world.sunLight.intensity = state.flareActive ? 1400000 : 900000;

    // Target panel + radar.
    if (near) {
      if (!targetSite) targetSite = near.site;
      // Edge distance, never negative: the autopilot stops at standoff,
      // but a coast-through must never show "-27 SU".
      const d = Math.max(0, Math.hypot(targetSite.x - ship.pos.x, targetSite.z - ship.pos.z) - targetSite.size);
      hud.updateTarget(
        targetSite, d,
        targetSite.kind !== "relay" && !targetSite.surveyed && !targetSite.scanned && d <= state.scanRange,
        targetSite.kind !== "relay" && !targetSite.surveyed && d <= SURVEY_RANGE,
        () => ship.setCourse(targetSite),
        () => tryScan(),
        () => trySurvey()
      );
    } else {
      hud.updateTarget(null, 0, false, false, null, null, null);
    }
    hud.drawRadar(ship.pos, ship.heading, state.sector.sites, state.stormPos, state.flareActive);
    hud.updateMeters(state);

    if (state.phase === "won") endGame(true);
    else if (state.phase === "lost") endGame(false);
  }

  // Docked in the outfitter: hull repairs tick here (and only here), with
  // the live credit count visible in the outfitter panel.
  if (state.phase === "upgrade") {
    const nearR = nearestToShip();
    if (nearR && nearR.site.kind === "relay" && nearR.dist < 120) {
      state.repairTick(dt, true);
    }
    const upEl = document.getElementById("up-credits");
    if (upEl) upEl.textContent = "Credits on hand: " + Math.floor(state.credits) + " cr.";
  }

  const lookTarget = targetSite && ship.autopilot ? targetSite : null;
  updateCamera(world.camera, ship, lookTarget, dt, t);
  world.renderer.render(world.scene, world.camera);
}

requestAnimationFrame(frame);

// ---------- playtest hooks ----------
// Used by the screenshot run to stage real game states (fly/scan/survey
// through the same functions the keys call). Not a cheat: the game renders
// its own state, and every hook calls the same code path as the player.
window.__void = {
  state,
  ship,
  camera: world.camera,
  start: startGame,
  warpTo(siteName, dist) {
    const site = state.sector.sites.find((s) => s.name.toLowerCase().includes(siteName.toLowerCase()));
    if (!site) return null;
    ship.stop();
    const a = Math.atan2(ship.pos.z - site.z, ship.pos.x - site.x) || 0.7;
    const d = (dist == null ? site.size + 60 : dist);
    ship.pos.set(site.x + Math.cos(a) * d, 0, site.z + Math.sin(a) * d);
    ship.heading = Math.atan2(site.x - ship.pos.x, site.z - ship.pos.z);
    targetSite = site;
    return site;
  },
  scan: tryScan,
  survey: trySurvey,
  dock: tryDock,
  setCourse(name) {
    const site = state.sector.sites.find((s) => s.name.toLowerCase().includes(name.toLowerCase()));
    if (site) { targetSite = site; ship.setCourse(site); }
    return site;
  },
};
