// npcs.js — the other souls in the dark: drifter prospectors who fly
// their own patrols between the worlds, hail the Kestrel when she passes,
// and the derelict encounter — board a dead ship or leave her be.
import * as THREE from "three";
import { mulberry32, range } from "./rng.js";

const HAILS = [
  "'Rich pickings near the rust dunes today — mind the flares.'",
  "'The storm ate my starboard tank. Keep your fuel above half, friend.'",
  "'Prospector Voss? Heard the Beacon sing again last night. It knows your name now.'",
  "'Sold thirty ore at the Crown Relay. Prices are fat out here.'",
  "'The derelicts keep their cargo. The dead don't spend it.'",
  "'If the Vault is real, Voss, chart it before the vultures do.'",
];

const NAMES = ["SSV Gull", "SSV Lantern", "SSV Moth"];

// One small prospector per sector, looping between two of its sites.
export class DrifterFleet {
  constructor(sectors) {
    this.ships = [];
    const rand = mulberry32(90210);
    const colors = [0xffb347, 0x7fd0ff, 0xc9a0ff];
    sectors.forEach((sector, i) => {
      const mesh = buildDrifterMesh(colors[i % colors.length]);
      mesh.scale.setScalar(0.62);
      const a = sector.sites[1 + (i % 4)];
      const b = sector.sites[3 + (i % 2)];
      this.ships.push({
        mesh, sectorIndex: i,
        from: { x: a.x, z: a.z }, to: { x: b.x, z: b.z },
        t: rand(), speed: range(rand, 0.008, 0.014),
        heading: 0, name: NAMES[i % NAMES.length],
        hailAt: 0, hailCount: 0,
      });
    });
  }

  // Drift along the patrol leg, turn around at each end. Returns a hail
  // line when a drifter passes close to the player's ship.
  update(dt, now, playerPos, playerSector) {
    let hail = null;
    for (const d of this.ships) {
      d.t += d.speed * dt * 8;
      if (d.t > 1) { d.t = 0; const f = d.from; d.from = d.to; d.to = f; }
      const x = d.from.x + (d.to.x - d.from.x) * d.t;
      const z = d.from.z + (d.to.z - d.from.z) * d.t;
      d.heading = Math.atan2(d.to.x - d.from.x, d.to.z - d.from.z);
      d.mesh.position.set(x, Math.sin(now / 700 + d.t * 9) * 2.5, z);
      d.mesh.rotation.y = d.heading;
      if (d.sectorIndex === playerSector && now - d.hailAt > 45000) {
        const dist = Math.hypot(playerPos.x - x, playerPos.z - z);
        if (dist < 260) {
          d.hailAt = now;
          hail = d.name + " hails: " + HAILS[d.hailCount % HAILS.length];
          d.hailCount++;
        }
      }
    }
    return hail;
  }
}

function buildDrifterMesh(accentHex) {
  const g = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0x9aa8c0, roughness: 0.5, metalness: 0.6 });
  const accent = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, metalness: 0.5, emissive: accentHex, emissiveIntensity: 0.25 });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.2, 8, 4), hull);
  nose.rotation.x = Math.PI / 2; nose.rotation.y = Math.PI / 4; nose.position.z = 3;
  g.add(nose);
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 6.5), hull);
  body.position.z = -1.8;
  g.add(body);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 3), accent);
    wing.position.set(side * 4.2, 0, -2.4);
    g.add(wing);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8),
    new THREE.MeshBasicMaterial({ color: accentHex }));
  lamp.position.set(0, 1, -2);
  g.add(lamp);
  return g;
}

// The derelict encounter: first approach to any derelict offers the choice.
// Boarding pays data and credits but the dead ship bites back (hull loss).
export const DERELICT_ENCOUNTER = {
  title: "THE MARROW IS NOT EMPTY",
  body: "Your lamps catch movement behind the derelict's cracked viewports — a salvage drone, still warm, still guarding the vaults. Board her and strip the cargo, or leave the dead their ship?",
  board: { label: "BOARD HER — risk 12 hull", hullCost: 12, data: 50, credits: 30 },
  leave: { label: "LEAVE HER BE" },
};
