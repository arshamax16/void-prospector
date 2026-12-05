// ship.js — the SSV Kestrel: its mesh, Newtonian-ish flight on the sector
// plane, autopilot, and the chase camera that keeps the destination in view.
import * as THREE from "three";

export function buildShipMesh() {
  const ship = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.35, metalness: 0.7 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.4, metalness: 0.5, emissive: 0x442200 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c3a5e, roughness: 0.1, metalness: 0.9 });

  // Arrowhead hull.
  const nose = new THREE.Mesh(new THREE.ConeGeometry(3.2, 11, 4), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.rotation.y = Math.PI / 4;
  nose.position.z = 4;
  ship.add(nose);

  const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.6, 9), hullMat);
  body.position.z = -2.5;
  ship.add(body);

  // Wings.
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.5, 4.5), accentMat);
    wing.position.set(side * 6.2, 0, -3.5);
    wing.rotation.z = side * -0.16;
    ship.add(wing);
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 3.4, 10), glassMat);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(side * 3.4, 0, -7);
    ship.add(engine);
  }

  // Cockpit canopy.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.7, 14, 10), glassMat);
  canopy.scale.set(1, 0.55, 1.6);
  canopy.position.set(0, 1.1, 1.5);
  ship.add(canopy);

  // Dorsal sensor mast and dish: the ship reads as a surveyor, not a toy.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 4.5, 8), hullMat);
  mast.position.set(0, 3, -2);
  ship.add(mast);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), accentMat);
  dish.rotation.x = -Math.PI / 2.6;
  dish.position.set(0, 5.2, -2);
  ship.add(dish);

  // Cargo pods slung under the wings, with amber stripes.
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 5, 10), hullMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 5.6, -1.4, -3.5);
    ship.add(pod);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 5.2), accentMat);
    stripe.position.set(side * 5.6, -0.1, -3.5);
    ship.add(stripe);
  }

  // Twin engine flames: cones that stretch and flicker with thrust.
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffa63d, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const flames = [];
  for (const side of [-1, 1]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7, 10), flameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side * 3.4, 0, -11.5);
    ship.add(flame);
    flames.push(flame);
  }
  ship.userData.flames = flames;

  // Engine glow: a sprite that flares with thrust.
  const glowTex = makeGlowTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x66aaff, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.0,
  }));
  glow.scale.set(10, 10, 1);
  glow.position.set(0, 0, -9.5);
  ship.add(glow);
  ship.userData.engineGlow = glow;

  // Navigation lights.
  for (const [x, color] of [[-6.8, 0xff4444], [6.8, 0x44ff88]]) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 8, 8),
      new THREE.MeshBasicMaterial({ color })
    );
    lamp.position.set(x, 0.4, -3.5);
    ship.add(lamp);
  }

  ship.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  // A hero ship reads on screen: bigger than the v1 toy, with the detail
  // to match a close camera.
  ship.scale.setScalar(1.6);
  return ship;
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(120,180,255,0.7)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Ship {
  constructor(mesh) {
    this.mesh = mesh;
    this.pos = new THREE.Vector3(90, 0, 60); // parked just off Tessell Relay
    this.vel = new THREE.Vector3(0, 0, 0);
    this.heading = Math.PI * 0.75; // facing out into the sector
    this.thrusting = false;
    this.autopilot = null; // site id, or null
    this.enginePower = 1;   // upgrade multiplier
    this.maxSpeed = 95;
  }

  get speed() { return this.vel.length(); }

  // dt in seconds. input: {thrust, turn, brake}. Returns fuel burned.
  // center is the current sector's centre: the ship stays inside it.
  update(dt, input, upgrades, center) {
    const turnRate = 2.6 * (upgrades.engine >= 2 ? 1.15 : 1);
    if (input.turn !== 0) {
      this.heading += input.turn * turnRate * dt;
      this.autopilot = null;
    }
    let fuelBurn = 0;
    this.thrusting = false;

    if (this.autopilot) {
      fuelBurn += this.autopilotStep(dt, upgrades);
    } else if (input.thrust) {
      this.thrusting = true;
      const accel = 34 * this.enginePower;
      this.vel.x += Math.sin(this.heading) * accel * dt;
      this.vel.z += Math.cos(this.heading) * accel * dt;
      fuelBurn += 1.6 * dt;
    }
    if (input.brake) {
      this.vel.multiplyScalar(Math.max(0, 1 - 2.4 * dt));
      this.autopilot = null;
    }

    // Gentle drag so the ship settles; hard cap on speed.
    this.vel.multiplyScalar(Math.max(0, 1 - 0.12 * dt));
    if (this.vel.length() > this.maxSpeed * this.enginePower) {
      this.vel.setLength(this.maxSpeed * this.enginePower);
    }

    this.pos.addScaledVector(this.vel, dt);
    // Keep the ship inside its current sector (sectors are far apart).
    // A sector's centre is cx/cz (a plain {x, z} point works too).
    const cx = center ? (center.cx != null ? center.cx : (center.x || 0)) : 0;
    const cz = center ? (center.cz != null ? center.cz : (center.z || 0)) : 0;
    const r = Math.hypot(this.pos.x - cx, this.pos.z - cz);
    if (r > 1480) {
      const s = 1480 / r;
      this.pos.x = cx + (this.pos.x - cx) * s;
      this.pos.z = cz + (this.pos.z - cz) * s;
      this.vel.multiplyScalar(-0.25);
      this.autopilot = null;
    }

    // Mesh follows state; slight banking into turns and a gentle bob.
    this.mesh.position.set(this.pos.x, Math.sin(performance.now() / 900) * 1.6, this.pos.z);
    this.mesh.rotation.y = this.heading;
    this.mesh.rotation.z = -input.turn * 0.28;
    this.mesh.userData.engineGlow.material.opacity = this.thrusting ? 0.9 : 0.15;
    const glowScale = this.thrusting ? 16 : 8;
    this.mesh.userData.engineGlow.scale.set(glowScale, glowScale, 1);
    // Twin flames stretch with thrust and flicker; they die to embers at rest.
    const flames = this.mesh.userData.flames || [];
    const flick = this.thrusting ? 1 + Math.sin(performance.now() / 45) * 0.18 : 0.35;
    for (const f of flames) {
      f.scale.set(flick, this.thrusting ? 1.35 : 0.4, flick);
      f.material.opacity = this.thrusting ? 0.9 : 0.25;
    }
    return fuelBurn;
  }

  // Sun position (matches the flare ring in world.js) and the keep-out
  // radius the autopilot steers around: the straight line to Rust Dune
  // ends inside the flare zone, so a raw straight-line course is a
  // death sentence. A waypoint on the near side of the sun keeps the
  // cruise outside the zone; only the final approach dips inside it.
  autopilotStep(dt, upgrades) {
    let target = this.autopilotTarget;
    if (!target) { this.autopilot = null; return 0; }
    if (this.autopilotWaypoint) {
      const wd = Math.hypot(this.autopilotWaypoint.x - this.pos.x, this.autopilotWaypoint.z - this.pos.z);
      // A waypoint counts as reached when close AND slow. (The first
      // version only cleared inside 90 SU, but hard braking parks the
      // ship just outside that radius — a deadlock: no thrust, no clear.
      // Playtest v2 leg 1 sat there 240 s.)
      if (wd < 130 && this.vel.length() < 14) {
        this.autopilotWaypoint = null;
      } else {
        target = this.autopilotWaypoint;
      }
    }
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let diff = want - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnRate = 2.6;
    const step = Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
    this.heading += step;
    this.thrusting = false;
    let burn = 0;
    const cruise = this.maxSpeed * this.enginePower;
    const isWaypoint = target === this.autopilotWaypoint;
    // Waypoints are just a detour point: stop/brake distances are wide.
    // Real destinations stop at survey standoff (edge ~85 SU).
    const stopDist = isWaypoint ? 130 : target.size + 85;
    const brakeDist = isWaypoint ? 200 : target.size + 130;
    const aligned = Math.abs(diff) < 0.5;
    if (!isWaypoint && dist <= stopDist && this.vel.length() < 12) {
      this.autopilot = null; // arrived: hold position
      this.vel.multiplyScalar(0.25);
    } else if (dist <= stopDist) {
      // Too fast on the doorstep: brake hard, never fly through the centre.
      this.vel.multiplyScalar(Math.max(0, 1 - 4.5 * dt));
    } else if (dist < brakeDist && this.vel.length() > 14) {
      // Too fast, too close: brake hard.
      this.vel.multiplyScalar(Math.max(0, 1 - 4.5 * dt));
    } else if (aligned && this.vel.length() < cruise * 0.85) {
      // Thrust when roughly aligned and below ~85% of cruise speed, so
      // the cruise itself is a free coast instead of burning fuel at the
      // speed cap the whole way. Close in, this is a gentle creep that
      // always makes progress — no dead band between brake and arrival.
      this.thrusting = true;
      const accel = 34 * this.enginePower;
      this.vel.x += Math.sin(this.heading) * accel * dt;
      this.vel.z += Math.cos(this.heading) * accel * dt;
      burn = 1.1 * dt;
    } else if (dist < brakeDist) {
      // Slow and close but not aligned: ease off.
      this.vel.multiplyScalar(Math.max(0, 1 - 1.5 * dt));
    }
    return burn;
  }

  setCourse(site, sun) {
    this.autopilot = site.id;
    this.autopilotTarget = site;
    this.autopilotWaypoint = null;
    // Route around the sector sun when the straight line passes near it.
    const SUN = sun || { x: -900, z: -700 };
    const KEEPOUT = 520;
    const dx = site.x - this.pos.x;
    const dz = site.z - this.pos.z;
    const len2 = dx * dx + dz * dz;
    if (len2 > 0) {
      let t = ((SUN.x - this.pos.x) * dx + (SUN.z - this.pos.z) * dz) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = this.pos.x + t * dx;
      const cz = this.pos.z + t * dz;
      if (Math.hypot(SUN.x - cx, SUN.z - cz) < KEEPOUT) {
        const mx = this.pos.x + dx / 2 - SUN.x;
        const mz = this.pos.z + dz / 2 - SUN.z;
        const ml = Math.hypot(mx, mz) || 1;
        this.autopilotWaypoint = { x: SUN.x + (mx / ml) * 560, z: SUN.z + (mz / ml) * 560, size: 0 };
      }
    }
  }

  stop() {
    this.autopilot = null;
    this.autopilotTarget = null;
    this.autopilotWaypoint = null;
    this.vel.set(0, 0, 0);
  }
}

// Chase camera: above and behind the ship, looking ahead toward its heading
// (or toward the autopilot target, so the destination is on screen).
export function updateCamera(camera, ship, target, dt, time) {
  const back = 112;
  const up = 80;
  const hx = Math.sin(ship.heading);
  const hz = Math.cos(ship.heading);
  const wantPos = new THREE.Vector3(
    ship.pos.x - hx * back,
    up + Math.sin(time * 0.4) * 2,
    ship.pos.z - hz * back
  );
  camera.position.lerp(wantPos, Math.min(1, dt * 3.2));
  const look = new THREE.Vector3(ship.pos.x + hx * 60, 0, ship.pos.z + hz * 60);
  if (target) {
    // Blend the look point toward the target so the destination stays visible.
    look.lerp(new THREE.Vector3(target.x, target.y, target.z), 0.35);
  }
  camera.lookAt(look);
}

// Cinematic framing for the screenshot run: put the camera on a chosen
// bearing around a site, with the ship between the lens and the world.
export function frameCinematicShot(camera, ship, site, opts) {
  const o = opts || {};
  const bearing = o.bearing == null ? 0.8 : o.bearing;
  const dist = o.dist == null ? site.size * 3.4 + 90 : o.dist;
  const height = o.height == null ? site.size * 0.9 + 40 : o.height;
  const cx = site.x + Math.sin(bearing) * dist;
  const cz = site.z + Math.cos(bearing) * dist;
  camera.position.set(cx, height, cz);
  const mid = new THREE.Vector3(
    (ship.pos.x + site.x) / 2, (site.y || 0) * 0.5, (ship.pos.z + site.z) / 2
  );
  camera.lookAt(mid);
}
