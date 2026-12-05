// main.js — boots Void Prospector: input, the frame loop, click-to-fly,
// scan/survey keys, and the playtest hooks the screenshot run uses.
import * as THREE from "three";
import { buildWorld, resizeRenderer } from "./world.js";
import { buildShipMesh, Ship, updateCamera, frameCinematicShot } from "./ship.js";
import { GameState, UPGRADE_DEFS, SURVEY_RANGE, SURVEY_FUEL_COST } from "./game.js";
import { Hud } from "./hud.js";
import { SoundBank } from "./audio.js";
import { MISSIONS, checkMissions } from "./missions.js";
import { DrifterFleet, DERELICT_ENCOUNTER } from "./npcs.js";

const state = new GameState();
const world = buildWorld(state.sectors);
const hud = new Hud();
const sounds = new SoundBank();

const shipMesh = buildShipMesh();
world.scene.add(shipMesh);
const ship = new Ship(shipMesh);

// Drifters: the other prospectors working these sectors.
const drifters = new DrifterFleet(state.sectors);
for (const d of drifters.ships) world.scene.add(d.mesh);

const keys = {};
let targetSite = null; // currently selected site (target panel)
let lastFrame = performance.now();
let surveyTickSound = 0;
let flareToastAt = 0;
let refuelToasted = false;
let cinematicUntil = 0; // a staged shot holds the camera still this long

// ---------- input ----------
window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (state.phase === "playing") {
    if (e.code === "KeyE") tryScan();
    if (e.code === "KeyF") trySurvey();
    if (e.code === "KeyB") tryDock();
    if (e.code === "KeyG") tryWarp();
    if (e.code === "KeyJ") toggleMissions();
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
        ship.setCourse(found, state.sector.sun);
        hud.toast("Course set: " + found.name + " — dock to refuel and outfit");
      } else if (found.kind === "gate") {
        ship.setCourse(found, state.sector.sun);
        hud.toast("Course set: " + found.name + " — press G in range to warp (needs Warp Drive)");
      } else {
        ship.setCourse(found, state.sector.sun);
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

// Missions pay out the moment they complete: toast it, log it, refresh
// the board if it is open. Cheap enough to run after any event.
function checkMissionsNow() {
  const fresh = checkMissions(state);
  for (const m of fresh) {
    sounds.mission();
    hud.toast("✓ MISSION COMPLETE — " + m.name + " (+ " + m.reward + " cr)", 4200);
    hud.log("<b>Mission complete: " + m.name + ".</b> +" + m.reward + " cr. " + m.desc, true, state.elapsed);
  }
  if (fresh.length > 0 && hud.missionsVisible()) hud.showMissions(state, MISSIONS);
}

function toggleMissions() {
  if (hud.missionsVisible()) hud.hideMissions();
  else hud.showMissions(state, MISSIONS);
}

function tryWarp() {
  const gate = state.sector.sites.find((s) => s.kind === "gate");
  if (!gate) return;
  const dGate = Math.hypot(gate.x - ship.pos.x, gate.z - ship.pos.z) - gate.size;
  if (dGate > 150) {
    hud.toast("Fly to the warp gate to jump sectors (" + Math.round(dGate) + " SU away)");
    return;
  }
  const res = state.tryWarp();
  if (!res.ok) { hud.toast(res.reason, 4500); return; }
  sounds.warp();
  // Arrive parked just off the next sector's relay.
  const relay = res.sector.sites.find((s) => s.kind === "relay");
  ship.stop();
  ship.pos.set(relay.x + 90, 0, relay.z + 60);
  ship.heading = Math.PI * 0.75;
  targetSite = relay;
  world.camera.position.set(relay.x - 80, 190, relay.z + 320);
  hud.log("<b>Warp complete.</b> The stars rearrange themselves: " + res.sector.name +
    " (" + (state.sectorIndex + 1) + " of 3).", true, state.elapsed);
  hud.toast("Warped to " + res.sector.name + " — " + res.cost + " fuel", 4000);
  checkMissionsNow();
}

function tryScan() {
  const near = nearestToShip();
  if (!near) return;
  const site = near.site;
  if (site.kind === "relay") { hud.toast("The Relay needs no scan — dock and outfit."); return; }
  if (site.kind === "gate") { hud.toast("The warp gate needs no scan — fly through it with a Warp Drive."); return; }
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
  if (site.kind === "gate") { tryWarp(); return; }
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
    hud.setSurveyProgress(0, (GameState.isLandable(site.kind) ? "LANDING ON " : "SURVEYING ") + site.name.toUpperCase() + "…");
  }
}

function tryDock() {
  const near = nearestToShip();
  if (!near || near.site.kind !== "relay" || near.dist > 120) {
    hud.toast("Dock at a relay to refuel and buy upgrades");
    return;
  }
  state.phase = "upgrade";
  sounds.coin();
  targetSite = near.site;
  const upTitle = document.getElementById("up-title");
  if (upTitle) upTitle.textContent = near.site.name.toUpperCase() + " — OUTFITTER";
  hud.updateTarget(near.site, near.dist, false, false,
    () => ship.setCourse(near.site, state.sector.sun), () => {}, () => {}, () => {});
  const refreshTrade = () => hud.showTrade(state, (kind, amount) => {
    const gain = kind === "ore" ? state.sellOre(amount) : state.sellData(amount);
    if (gain > 0) {
      sounds.coin();
      hud.toast("Sold " + kind + " for +" + gain + " cr");
      refreshTrade();
      refreshUpgrades();
      checkMissionsNow();
    } else {
      hud.toast("Nothing to sell");
    }
  });
  const refreshUpgrades = () => hud.showUpgrades(state, UPGRADE_DEFS, (def) => {
    if (state.buyUpgrade(def)) {
      sounds.coin();
      hud.toast(def.name + " installed");
      refreshUpgrades();
      refreshTrade();
      checkMissionsNow();
    } else {
      hud.toast("Cannot buy that right now");
    }
  }, closeDock);
  refreshUpgrades();
  refreshTrade();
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
  hud.log("<b>Launch.</b> The Kestrel clears Tessell Relay and three sectors open up — twenty-one sites to chart, one beacon to find, one Vault to open.", true, 0);
  hud.log("Fuel <b>100</b> · Hull <b>100</b> · Credits <b>40</b>. First stop: scan the nearest world. Press <b>J</b> for the mission board.", false, 0);
  hud.toast("Fly with W A S D — or click a world to autopilot there");
}

function endGame(won) {
  hud.setSurveyProgress(null);
  sounds.setEngine(false, 0);
  if (won) {
    sounds.discovery();
    hud.showEnd(true, "THE ATLAS IS COMPLETE", "Every world surveyed, the Lost Beacon answered, the Vault opened. Captain Voss brings the atlas home — three sectors on the charts now, and the Kestrel's name is on every page of it.", state.endStatsHtml(), restartGame);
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
  hud.log("<b>Launch.</b> The Kestrel clears Tessell Relay and three sectors open up — twenty-one sites to chart, one beacon to find, one Vault to open.", true, 0);
}

document.getElementById("launch-btn").addEventListener("click", startGame);
document.getElementById("again-btn").addEventListener("click", restartGame);

// ---------- frame loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;

  // Ambient motion: planets drift on their orbits, clouds turn, the
  // storm wanders, drifters fly their patrols, labels fade with distance.
  for (const sec of state.sectors) {
    for (const site of sec.sites) {
      const g = world.siteMeshes.get(site.id);
      if (g && site.kind !== "relay") {
        g.rotation.y += dt * 0.05;
      }
    }
  }
  for (const o of world.orbiters) {
    o.mesh.position.set(
      Math.cos(t * o.speed + o.phase) * o.radius, o.y,
      Math.sin(t * o.speed + o.phase) * o.radius
    );
  }
  for (const c of world.clouds) {
    c.mesh.rotation.y += dt * c.speed;
  }
  const hail = drifters.update(dt, now, ship.pos, state.sectorIndex);
  if (hail && state.phase === "playing") {
    hud.log("<b>Comms — " + hail + "</b>", false, state.elapsed);
    hud.toast(hail, 4500);
  }
  for (const l of world.labelSprites) {
    const d = Math.hypot(l.site.x - ship.pos.x, l.site.z - ship.pos.z);
    const isTarget = targetSite && l.site.id === targetSite.id;
    l.sprite.material.opacity = isTarget ? 1 : Math.max(0.12, Math.min(0.9, 1.7 - d / 650));
  }
  world.storm.position.set(state.stormPos.x, 10 + Math.sin(t * 0.5) * 12, state.stormPos.z);
  world.sunGlows[state.sectorIndex].material.opacity = 0.85 + Math.sin(t * 1.4) * 0.1;
  world.shipLight.position.set(ship.pos.x, 50, ship.pos.z);

  if (state.phase === "playing") {
    const input = {
      thrust: keys["KeyW"] || keys["ArrowUp"],
      turn: (keys["KeyA"] || keys["ArrowLeft"] ? 1 : 0) - (keys["KeyD"] || keys["ArrowRight"] ? 1 : 0),
      brake: keys["KeyS"] || keys["ArrowDown"] || keys["Space"],
    };
    ship.enginePower = state.enginePower;
    const burn = ship.update(dt, input, state.upgrades, state.sector);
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
        const y = done.lastYield || { ore: done.ore, data: done.data, credits: done.credits, landed: false };
        hud.log("<b>Surveyed " + done.name + ".</b> " + done.flavour +
          (y.landed ? " Landed on the surface. " : " ") +
          "Yield: +" + y.ore + " ore, +" + y.data + " data, +" + y.credits + " cr.",
          true, state.elapsed);
        hud.toast("✓ " + done.name + " surveyed — Atlas " + state.surveyedCount + " / " + state.totalSites);
        if (done.kind === "beacon") {
          hud.log("<b>THE LOST BEACON ANSWERS.</b> Ninety years of calling, and it was waiting for a survey ship with a working ear.", true, state.elapsed);
        }
        if (done.kind === "vault") {
          hud.log("<b>THE VAULT OPENS.</b> Gold light pours out of the dark. Whatever the old ones sealed away — it is yours now, and the atlas is complete.", true, state.elapsed);
        }
        checkMissionsNow();
      } else {
        hud.setSurveyProgress(state.surveying.progress, (state.surveying.landed ? "SURVEYING SURFACE — " : "SURVEYING ") + state.surveying.site.name.toUpperCase() + "…");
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

    // Flare ring + sun brightness, for THIS sector's sun.
    world.flareRings[state.sectorIndex].material.opacity = state.flareActive ? 0.55 + Math.sin(t * 8) * 0.2 : 0;
    world.sunLights[state.sectorIndex].intensity = state.flareActive ? 1400000 : 900000;

    // Derelict encounter: first approach to a derelict offers the choice.
    const nearD = state.sector.sites.find((s) => s.kind === "derelict" && !state.encounteredDerelicts[s.id] && Math.hypot(s.x - ship.pos.x, s.z - ship.pos.z) - s.size < 150);
    if (nearD) {
      state.encounteredDerelicts[nearD.id] = true;
      state.phase = "encounter";
      sounds.discovery();
      hud.showEncounter(DERELICT_ENCOUNTER, () => {
        state.phase = "playing";
        state.hull = Math.max(1, state.hull - DERELICT_ENCOUNTER.board.hullCost);
        state.data += DERELICT_ENCOUNTER.board.data;
        state.credits += DERELICT_ENCOUNTER.board.credits;
        hud.log("<b>Boarded " + nearD.name + ".</b> The salvage drone stood down — barely. +" +
          DERELICT_ENCOUNTER.board.data + " data, +" + DERELICT_ENCOUNTER.board.credits +
          " cr, −" + DERELICT_ENCOUNTER.board.hullCost + " hull.", true, state.elapsed);
        checkMissionsNow();
      }, () => {
        state.phase = "playing";
        hud.log("Left " + nearD.name + " to the dark. The dead keep their cargo — this time.", false, state.elapsed);
      });
    }

    // Target panel + radar.
    if (near) {
      if (!targetSite) targetSite = near.site;
      // Edge distance, never negative: the autopilot stops at standoff,
      // but a coast-through must never show "-27 SU".
      const d = Math.max(0, Math.hypot(targetSite.x - ship.pos.x, targetSite.z - ship.pos.z) - targetSite.size);
      hud.updateTarget(
        targetSite, d,
        targetSite.kind !== "relay" && targetSite.kind !== "gate" && !targetSite.surveyed && !targetSite.scanned && d <= state.scanRange,
        targetSite.kind !== "relay" && targetSite.kind !== "gate" && !targetSite.surveyed && d <= SURVEY_RANGE,
        () => ship.setCourse(targetSite, state.sector.sun),
        () => tryScan(),
        () => trySurvey(),
        () => tryWarp()
      );
    } else {
      hud.updateTarget(null, 0, false, false, null, null, null, null);
    }
    hud.drawRadar(ship.pos, ship.heading, state.sector.sites, state.stormPos, state.flareActive, state.sector);
    hud.updateMeters(state);
    checkMissionsNow();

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
  if (now < cinematicUntil) {
    // A staged shot holds its framing: the chase camera stays out of it.
  } else {
    updateCamera(world.camera, ship, lookTarget, dt, t);
  }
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
    let site = null, sectorIdx = 0;
    for (let i = 0; i < state.sectors.length && !site; i++) {
      const found = state.sectors[i].sites.find((s) => s.name.toLowerCase().includes(siteName.toLowerCase()));
      if (found) { site = found; sectorIdx = i; }
    }
    if (!site) return null;
    if (sectorIdx !== state.sectorIndex) {
      state.sectorIndex = sectorIdx;
      if (!state.sectorsVisited.includes(sectorIdx)) state.sectorsVisited.push(sectorIdx);
    }
    ship.stop();
    const a = Math.atan2(ship.pos.z - site.z, ship.pos.x - site.x) || 0.7;
    const d = (dist == null ? site.size + 60 : dist);
    ship.pos.set(site.x + Math.cos(a) * d, 0, site.z + Math.sin(a) * d);
    ship.heading = Math.atan2(site.x - ship.pos.x, site.z - ship.pos.z);
    targetSite = site;
    return site;
  },
  warpToSector(i) {
    const sec = state.sectors[i];
    if (!sec) return null;
    state.sectorIndex = i;
    if (!state.sectorsVisited.includes(i)) state.sectorsVisited.push(i);
    const relay = sec.sites.find((s) => s.kind === "relay");
    ship.stop();
    ship.pos.set(relay.x + 90, 0, relay.z + 60);
    ship.heading = Math.PI * 0.75;
    targetSite = relay;
    return sec;
  },
  // Frame a cinematic shot: camera on a chosen bearing around a site,
  // ship between lens and world. Holds the framing for 6 s.
  frameShot(siteName, opts) {
    const site = state.sectors.flatMap((s) => s.sites)
      .find((s) => s.name.toLowerCase().includes(siteName.toLowerCase()));
    if (!site) return null;
    frameCinematicShot(world.camera, ship, site, opts);
    cinematicUntil = performance.now() + 6000;
    return site;
  },
  warp: tryWarp,
  missions: () => checkMissions(state),
  scan: tryScan,
  survey: trySurvey,
  dock: tryDock,
  setCourse(name) {
    const site = state.sectors.flatMap((s) => s.sites)
      .find((s) => s.name.toLowerCase().includes(name.toLowerCase()));
    if (site) { targetSite = site; ship.setCourse(site, state.sector.sun); }
    return site;
  },
};
