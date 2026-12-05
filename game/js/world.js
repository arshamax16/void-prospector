// world.js — builds the 3D Veil Reach: starfield, nebula, sun, planets,
// the asteroid belt, the relay station and the drifting void storm.
import * as THREE from "three";
import { mulberry32, range } from "./rng.js";

function canvasTexture(size, painter) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  painter(c.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A planet's skin at 512px: mottled terrain, wavy storm bands, cloud
// streaks, rimmed craters — plus a grayscale twin used as a bump map so
// the terminator shows real relief instead of a flat disc.
function planetSkin(baseHex, accentHex, rand, bands, kind) {
  const base = "#" + baseHex.toString(16).padStart(6, "0");
  const accent = "#" + accentHex.toString(16).padStart(6, "0");
  const map = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    // Mottled terrain: soft blobs in base, accent, dark and light.
    const shades = [base, accent, "#000000", "#ffffff"];
    for (let i = 0; i < 300; i++) {
      const x = rand() * s, y = rand() * s, r = range(rand, 6, 46);
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, shades[Math.floor(rand() * shades.length)]);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = range(rand, 0.08, 0.3);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Wavy storm bands: rows of short dashes that wander with a sine.
    for (let i = 0; i < bands; i++) {
      const y0 = rand() * s;
      const amp = range(rand, 3, 10);
      const ph = rand() * Math.PI * 2;
      ctx.fillStyle = rand() > 0.5 ? accent : base;
      ctx.globalAlpha = range(rand, 0.15, 0.4);
      for (let x = 0; x < s; x += 8) {
        const y = y0 + Math.sin(x / 46 + ph) * amp;
        ctx.fillRect(x, y, 8, range(rand, 3, 9));
      }
    }
    // Cloud streaks: pale, soft, drifting across the disc.
    if (kind === "gas" || kind === "swamp" || kind === "ice") {
      for (let i = 0; i < 46; i++) {
        const x = rand() * s, y = rand() * s, w = range(rand, 40, 130);
        const g = ctx.createRadialGradient(x, y, 1, x, y, w);
        g.addColorStop(0, "rgba(255,255,255,0.5)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = range(rand, 0.1, 0.35);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, w, w * 0.32, range(rand, -0.4, 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Craters with lit rims.
    for (let i = 0; i < 60; i++) {
      const x = rand() * s, y = rand() * s, r = range(rand, 2, 9);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = "#000000";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = accent; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, y, r + 1, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
  // Bump twin: the same mottling in grayscale, for relief at the terminator.
  const bump = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 220; i++) {
      const x = rand() * s, y = rand() * s, r = range(rand, 4, 26);
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      const v = Math.floor(range(rand, 40, 215));
      g.addColorStop(0, "rgb(" + v + "," + v + "," + v + ")");
      g.addColorStop(1, "rgba(128,128,128,0)");
      ctx.globalAlpha = range(rand, 0.2, 0.55);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  });
  return { map, bump };
}

// A separate translucent cloud shell that drifts over the planet.
function cloudTexture(rand) {
  return canvasTexture(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = rand() * s, y = rand() * s, w = range(rand, 24, 90);
      const g = ctx.createRadialGradient(x, y, 1, x, y, w);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, w, w * 0.3, range(rand, -0.5, 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function nebulaTexture(rand, hueA, hueB) {
  return canvasTexture(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      const g = ctx.createRadialGradient(
        rand() * s, rand() * s, 2, rand() * s, rand() * s, range(rand, 30, 90));
      const hue = rand() > 0.5 ? hueA : hueB;
      g.addColorStop(0, `hsla(${hue}, 80%, 55%, 0.16)`);
      g.addColorStop(1, "hsla(0, 0%, 0%, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  });
}

export function buildWorld(sectors) {
  const rand = mulberry32(sectors[0].seed + 7);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  scene.fog = new THREE.FogExp2(0x02030a, 0.00028);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 9000);
  camera.position.set(0, 190, 320);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById("scene-wrap").appendChild(renderer.domElement);

  // ---- lights: one sun per sector, a cool fill so the night side is
  // never pitch black, and a soft ambient to lift the shadows ----
  const sunLights = [];
  const sunGlows = [];
  const flareRings = [];
  for (const sector of sectors) {
    const sunLight = new THREE.PointLight(0xffe0b0, 900000, 0, 1.6);
    sunLight.position.set(sector.sun.x, 60, sector.sun.z);
    scene.add(sunLight);
    sunLights.push(sunLight);
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(90, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0xffc861 })
    );
    sun.position.set(sector.sun.x, 60, sector.sun.z);
    scene.add(sun);
    const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(rand, 45, 30), color: 0xffb347, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sunGlow.scale.set(560, 560, 1);
    sunGlow.position.copy(sun.position);
    scene.add(sunGlow);
    sunGlows.push(sunGlow);
    // Hot core flare on top of the glow, for a sun that reads as a star.
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(rand, 50, 35), color: 0xfff3c4, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
    }));
    core.scale.set(260, 260, 1);
    core.position.copy(sun.position);
    scene.add(core);
    // Flare warning ring around this sector's sun.
    const flareRing = new THREE.Mesh(
      new THREE.RingGeometry(150, 165, 64),
      new THREE.MeshBasicMaterial({
        color: 0xff5a3c, transparent: true, opacity: 0, side: THREE.DoubleSide,
      })
    );
    flareRing.rotation.x = Math.PI / 2;
    flareRing.position.set(sector.sun.x, 30, sector.sun.z);
    scene.add(flareRing);
    flareRings.push(flareRing);
  }
  scene.add(new THREE.AmbientLight(0x445577, 1.6));
  const rim = new THREE.DirectionalLight(0x88aaff, 0.9);
  rim.position.set(400, 300, 500);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffd9a0, 0.25);
  fill.position.set(-500, -200, -600);
  scene.add(fill);

  // ---- starfield: a dense shell, a bright layer, and a milky-way band ----
  const starGeo = new THREE.BufferGeometry();
  const starCount = 6500;
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  const palette = [new THREE.Color(0xffffff), new THREE.Color(0xbfd4ff), new THREE.Color(0xffe6b0)];
  for (let i = 0; i < starCount; i++) {
    const r = range(rand, 1800, 4200);
    const t = rand() * Math.PI * 2;
    const p = Math.acos(range(rand, -1, 1));
    pos[i * 3] = r * Math.sin(p) * Math.cos(t);
    pos[i * 3 + 1] = Math.abs(r * Math.cos(p)) * 0.6 - 120;
    pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
    const c = palette[Math.floor(rand() * palette.length)];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 2.4, vertexColors: true, sizeAttenuation: false,
  })));
  // Bright hero stars, few and large, so the sky has points of light.
  const brightGeo = new THREE.BufferGeometry();
  const brightCount = 420;
  const bpos = new Float32Array(brightCount * 3);
  const bcol = new Float32Array(brightCount * 3);
  for (let i = 0; i < brightCount; i++) {
    const r = range(rand, 2000, 4200);
    const t = rand() * Math.PI * 2;
    const p = Math.acos(range(rand, -1, 1));
    bpos[i * 3] = r * Math.sin(p) * Math.cos(t);
    bpos[i * 3 + 1] = Math.abs(r * Math.cos(p)) * 0.6 - 120;
    bpos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
    const c = palette[Math.floor(rand() * palette.length)];
    bcol[i * 3] = c.r; bcol[i * 3 + 1] = c.g; bcol[i * 3 + 2] = c.b;
  }
  brightGeo.setAttribute("position", new THREE.BufferAttribute(bpos, 3));
  brightGeo.setAttribute("color", new THREE.BufferAttribute(bcol, 3));
  scene.add(new THREE.Points(brightGeo, new THREE.PointsMaterial({
    size: 4.2, vertexColors: true, sizeAttenuation: false,
  })));
  // Milky-way band: a long soft ribbon of light across the sky.
  for (let i = 0; i < 9; i++) {
    const band = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(rand, 225, 260), color: 0x8fa8d8, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.28,
    }));
    const a = (i / 9) * Math.PI * 2;
    band.position.set(Math.cos(a) * 3600, range(rand, 300, 900), Math.sin(a) * 3600);
    band.scale.set(1500, 420, 1);
    scene.add(band);
  }

  // ---- nebula clouds, far out so they read as sky ----
  const nebulae = [];
  const nebHues = [[265, 200], [320, 280], [190, 230], [20, 45]];
  for (let i = 0; i < 7; i++) {
    const [hA, hB] = nebHues[i % nebHues.length];
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(rand, hA, hB), transparent: true, depthWrite: false,
      opacity: 0.85,
    }));
    const a = (i / 7) * Math.PI * 2;
    spr.position.set(Math.cos(a) * 2400, range(rand, -160, 260), Math.sin(a) * 2400);
    spr.scale.set(range(rand, 900, 1500), range(rand, 600, 1000), 1);
    scene.add(spr);
    nebulae.push(spr);
  }

  // ---- sector grids on the flight plane, bright enough to read as a map ----
  for (const sector of sectors) {
    const grid = new THREE.GridHelper(3200, 32, 0x2a4a7a, 0x1a2c50);
    grid.position.set(sector.cx, -46, sector.cz);
    grid.material.transparent = true;
    grid.material.opacity = 0.85;
    scene.add(grid);
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(1480, 1500, 96),
      new THREE.MeshBasicMaterial({ color: 0x3f6fb5, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    edge.rotation.x = Math.PI / 2;
    edge.position.set(sector.cx, -44, sector.cz);
    scene.add(edge);
  }

  // ---- planets, moons, relays, derelicts, beacons, gates, the Vault ----
  const siteMeshes = new Map();
  const orbiters = [];
  const clouds = [];
  const labelSprites = [];
  for (const sector of sectors) {
    for (const site of sector.sites) {
      const group = new THREE.Group();
      group.position.set(site.x, site.y, site.z);

      if (site.kind === "relay") {
        group.add(buildRelayStation(rand));
      } else if (site.kind === "derelict") {
        group.add(buildDerelict(rand));
      } else if (site.kind === "beacon") {
        group.add(buildBeacon(rand));
      } else if (site.kind === "gate") {
        group.add(buildWarpGate(rand));
      } else if (site.kind === "vault") {
        group.add(buildVault(rand));
      } else {
        const skin = planetSkin(site.color, site.accent, rand, site.kind === "gas" ? 16 : 7, site.kind);
        const planet = new THREE.Mesh(
          new THREE.SphereGeometry(site.size, 48, 32),
          new THREE.MeshStandardMaterial({ map: skin.map, bumpMap: skin.bump, bumpScale: 0.9, roughness: 0.85, metalness: 0.05 })
        );
        group.add(planet);
        // Drifting cloud shell over the worlds that have weather.
        if (site.kind === "gas" || site.kind === "swamp" || site.kind === "ice") {
          const shell = new THREE.Mesh(
            new THREE.SphereGeometry(site.size * 1.04, 32, 24),
            new THREE.MeshStandardMaterial({
              map: cloudTexture(rand), transparent: true, opacity: 0.55, depthWrite: false,
            })
          );
          group.add(shell);
          clouds.push({ mesh: shell, speed: 0.02 + rand() * 0.02 });
        }
        // Atmosphere glow: strong on gas giants and ice worlds, a faint
        // rim on every other world so the night side keeps its shape.
        const haloOp = (site.kind === "gas" || site.kind === "ice") ? 0.22 : 0.08;
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(site.size * 1.14, 32, 24),
          new THREE.MeshBasicMaterial({
            color: site.accent, transparent: true, opacity: haloOp,
            blending: THREE.AdditiveBlending, side: THREE.BackSide,
          })
        );
        group.add(halo);
        // Rings for the gas giant: a bright inner ring and a faint outer one.
        if (site.kind === "gas") {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(site.size * 1.35, site.size * 2.1, 64),
            new THREE.MeshBasicMaterial({
              color: 0xc9b8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
            })
          );
          ring.rotation.x = Math.PI / 2.6;
          group.add(ring);
          const ring2 = new THREE.Mesh(
            new THREE.RingGeometry(site.size * 2.2, site.size * 2.5, 64),
            new THREE.MeshBasicMaterial({
              color: 0x8f7fd0, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
            })
          );
          ring2.rotation.x = Math.PI / 2.6;
          group.add(ring2);
        }
        // Moons.
        for (let m = 0; m < site.moons; m++) {
          const moon = new THREE.Mesh(
            new THREE.SphereGeometry(site.size * 0.22, 16, 12),
            new THREE.MeshStandardMaterial({ color: 0xbfc8d8, roughness: 1 })
          );
          group.add(moon);
          orbiters.push({ mesh: moon, parent: group, radius: site.size * 1.9 + m * 22,
            speed: 0.25 + m * 0.12, phase: rand() * Math.PI * 2, y: range(rand, -8, 14) });
        }
      }

      // Small label sprite above every site; it fades with distance so
      // the frame is never eaten by text.
      const label = makeLabelSprite(site.name);
      label.position.y = site.size + 30;
      group.add(label);
      labelSprites.push({ sprite: label, site });

      scene.add(group);
      siteMeshes.set(site.id, group);
    }
  }

  // ---- asteroid belts, one ring per sector ----
  const allRocks = sectors.flatMap((s) => s.belt);
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 1, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, allRocks.length);
  const dummy = new THREE.Object3D();
  allRocks.forEach((rock, i) => {
    dummy.position.set(rock.x, rock.y, rock.z);
    dummy.scale.setScalar(rock.size);
    dummy.rotation.set(rock.phase, rock.phase * 1.7, 0);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  });
  scene.add(rocks);

  // ---- void storm: a drifting dark cloud that drains fuel ----
  const storm = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nebulaTexture(rand, 280, 260), color: 0x8a5adf, transparent: true,
    opacity: 0.75, depthWrite: false,
  }));
  storm.scale.set(420, 300, 1);
  storm.position.set(500, 10, 500);
  scene.add(storm);

  // ---- ship headlamp: keeps the Kestrel readable from any angle ----
  const shipLight = new THREE.PointLight(0xbfd4ff, 8000, 350, 1.8);
  shipLight.position.set(0, 50, 0);
  scene.add(shipLight);

  return { scene, camera, renderer, siteMeshes, orbiters, clouds, labelSprites, rocks, storm, flareRings, sunLights, sunGlows, shipLight };
}

function makeLabelSprite(text) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.font = "bold 30px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#000"; ctx.shadowBlur = 8;
  ctx.fillStyle = "#ffe9b0";
  ctx.fillText(text.toUpperCase(), 256, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(64, 8, 1);
  return spr;
}

function buildRelayStation(rand) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(14, 14, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0x3f6fb5, roughness: 0.5, metalness: 0.6 })
  );
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(26, 3.4, 10, 40),
    new THREE.MeshStandardMaterial({ color: 0x8fd0ff, roughness: 0.4, metalness: 0.7, emissive: 0x113355 })
  );
  g.add(ring);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(4, 2, 30),
      new THREE.MeshStandardMaterial({ color: 0x5a7bb5, roughness: 0.5, metalness: 0.6 })
    );
    arm.position.set(Math.cos((i / 3) * Math.PI * 2) * 30, 0, Math.sin((i / 3) * Math.PI * 2) * 30);
    arm.rotation.y = -(i / 3) * Math.PI * 2;
    g.add(arm);
  }
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(4, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  beacon.position.y = 12;
  g.add(beacon);
  return g;
}

function buildDerelict(rand) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x7d8aa5, roughness: 0.7, metalness: 0.55 });
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 60, 10), hullMat);
  spine.rotation.z = Math.PI / 2.4;
  g.add(spine);
  const pod = new THREE.Mesh(new THREE.SphereGeometry(10, 14, 10), hullMat);
  pod.position.set(24, 8, 0);
  g.add(pod);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(2, 22, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a5878, roughness: 0.85, metalness: 0.45 }));
  fin.position.set(-20, -4, 0);
  g.add(fin);
  // Lit windows: a dead ship that still shows a few warm lights.
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffc861 });
  for (let i = 0; i < 5; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), windowMat);
    win.position.set(-14 + i * 9, 6.5, 4);
    g.add(win);
  }
  const light = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff6e6e }));
  light.position.set(10, 12, 6);
  g.add(light);
  const light2 = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff6e6e }));
  light2.position.set(-26, 4, -4);
  g.add(light2);
  // Faint cold glow so the hull reads against the black.
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nebulaTexture(rand, 210, 230), color: 0x8fa8d8, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35,
  }));
  glow.scale.set(150, 110, 1);
  g.add(glow);
  return g;
}

function buildBeacon(rand) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(14, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd27a, emissive: 0xaa7711, roughness: 0.3, metalness: 0.8,
    })
  );
  g.add(core);
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(26, 1),
    new THREE.MeshBasicMaterial({ color: 0xffe9b0, wireframe: true, transparent: true, opacity: 0.5 })
  );
  g.add(shell);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nebulaTexture(rand, 45, 40), color: 0xffd27a, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8,
  }));
  glow.scale.set(180, 180, 1);
  g.add(glow);
  return g;
}

function buildWarpGate(rand) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(40, 4.5, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0x35e0d0, roughness: 0.3, metalness: 0.8,
      emissive: 0x0a5550, emissiveIntensity: 0.9,
    })
  );
  g.add(ring);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(38, 48),
    new THREE.MeshBasicMaterial({
      color: 0x35e0d0, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
    })
  );
  g.add(disc);
  for (let i = 0; i < 6; i++) {
    const pylon = new THREE.Mesh(
      new THREE.BoxGeometry(4, 4, 14),
      new THREE.MeshStandardMaterial({ color: 0x2a3f5a, roughness: 0.5, metalness: 0.7 })
    );
    const a = (i / 6) * Math.PI * 2;
    pylon.position.set(Math.cos(a) * 46, Math.sin(a) * 46, 0);
    pylon.rotation.z = a;
    g.add(pylon);
  }
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(3, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x9ff5ff })
  );
  core.position.set(0, 44, 0);
  g.add(core);
  return g;
}

function buildVault(rand) {
  const g = new THREE.Group();
  const door = new THREE.Mesh(
    new THREE.OctahedronGeometry(26, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd24a, emissive: 0x664400, emissiveIntensity: 0.7,
      roughness: 0.25, metalness: 0.9,
    })
  );
  g.add(door);
  for (const r of [38, 48]) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(r, 2.2, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0x8a6a20, roughness: 0.4, metalness: 0.85, emissive: 0x332200 })
    );
    band.rotation.x = Math.PI / 2.4;
    g.add(band);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nebulaTexture(rand, 48, 40), color: 0xffd24a, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7,
  }));
  glow.scale.set(220, 220, 1);
  g.add(glow);
  return g;
}

export function resizeRenderer(world) {
  world.camera.aspect = window.innerWidth / window.innerHeight;
  world.camera.updateProjectionMatrix();
  world.renderer.setSize(window.innerWidth, window.innerHeight);
}
