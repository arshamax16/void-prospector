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

function planetTexture(baseHex, accentHex, rand, bands) {
  return canvasTexture(256, (ctx, s) => {
    const base = "#" + baseHex.toString(16).padStart(6, "0");
    const accent = "#" + accentHex.toString(16).padStart(6, "0");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    // Horizontal bands for atmosphere / terrain.
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = rand() > 0.5 ? accent : base;
      ctx.globalAlpha = range(rand, 0.08, 0.3);
      const y = rand() * s;
      const h = range(rand, 4, 26);
      ctx.fillRect(0, y, s, h);
    }
    // Craters / blotches.
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rand() > 0.5 ? "#000000" : accent;
      ctx.beginPath();
      ctx.arc(rand() * s, rand() * s, range(rand, 1, 7), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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

export function buildWorld(sector) {
  const rand = mulberry32(sector.seed + 7);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03040c);
  scene.fog = new THREE.FogExp2(0x03040c, 0.00035);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 6000);
  camera.position.set(0, 190, 320);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById("scene-wrap").appendChild(renderer.domElement);

  // ---- lights: the sun does the heavy lifting, plus a soft ambient ----
  const sunLight = new THREE.PointLight(0xffe0b0, 900000, 0, 1.6);
  sunLight.position.set(-900, 60, -700);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x334466, 1.6));
  const rim = new THREE.DirectionalLight(0x88aaff, 0.7);
  rim.position.set(400, 300, 500);
  scene.add(rim);

  // ---- the sun itself ----
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc861 })
  );
  sun.position.set(-900, 60, -700);
  scene.add(sun);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nebulaTexture(rand, 45, 30), color: 0xffb347, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  sunGlow.scale.set(560, 560, 1);
  sunGlow.position.copy(sun.position);
  scene.add(sunGlow);

  // ---- starfield: three shells of points ----
  const starGeo = new THREE.BufferGeometry();
  const starCount = 2600;
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  const palette = [new THREE.Color(0xffffff), new THREE.Color(0xbfd4ff), new THREE.Color(0xffe6b0)];
  for (let i = 0; i < starCount; i++) {
    const r = range(rand, 1800, 3200);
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

  // ---- faint sector grid on the flight plane ----
  const grid = new THREE.GridHelper(3200, 32, 0x1c2f55, 0x12203c);
  grid.position.y = -46;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  scene.add(grid);

  // ---- planets, moons, relay, derelict, beacon ----
  const siteMeshes = new Map();
  const orbiters = [];
  for (const site of sector.sites) {
    const group = new THREE.Group();
    group.position.set(site.x, site.y, site.z);

    if (site.kind === "relay") {
      group.add(buildRelayStation(rand));
    } else if (site.kind === "derelict") {
      group.add(buildDerelict(rand));
    } else if (site.kind === "beacon") {
      group.add(buildBeacon(rand));
    } else {
      const tex = planetTexture(site.color, site.accent, rand, site.kind === "gas" ? 16 : 7);
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(site.size, 40, 28),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.05 })
      );
      group.add(planet);
      // Atmosphere rim for gas giants and ice worlds.
      if (site.kind === "gas" || site.kind === "ice") {
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(site.size * 1.12, 32, 24),
          new THREE.MeshBasicMaterial({
            color: site.accent, transparent: true, opacity: 0.14,
            blending: THREE.AdditiveBlending, side: THREE.BackSide,
          })
        );
        group.add(halo);
      }
      // Ring for the gas giant.
      if (site.kind === "gas") {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(site.size * 1.35, site.size * 2.05, 64),
          new THREE.MeshBasicMaterial({
            color: 0xc9b8ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide,
          })
        );
        ring.rotation.x = Math.PI / 2.6;
        group.add(ring);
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

    // Label sprite above every site.
    const label = makeLabelSprite(site.name);
    label.position.y = site.size + 34;
    group.add(label);

    scene.add(group);
    siteMeshes.set(site.id, group);
  }

  // ---- asteroid belt ----
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 1, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, sector.belt.length);
  const dummy = new THREE.Object3D();
  sector.belt.forEach((rock, i) => {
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

  // ---- flare warning ring around the sun ----
  const flareRing = new THREE.Mesh(
    new THREE.RingGeometry(150, 165, 64),
    new THREE.MeshBasicMaterial({
      color: 0xff5a3c, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
  );
  flareRing.rotation.x = Math.PI / 2;
  flareRing.position.set(-900, 30, -700);
  scene.add(flareRing);

  // ---- ship headlamp: keeps the Kestrel readable from any angle ----
  const shipLight = new THREE.PointLight(0xbfd4ff, 8000, 350, 1.8);
  shipLight.position.set(0, 50, 0);
  scene.add(shipLight);

  return { scene, camera, renderer, siteMeshes, orbiters, rocks, storm, flareRing, sunLight, sunGlow, shipLight };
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
  spr.scale.set(150, 18.75, 1);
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
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x5a6478, roughness: 0.8, metalness: 0.5 });
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 60, 10), hullMat);
  spine.rotation.z = Math.PI / 2.4;
  g.add(spine);
  const pod = new THREE.Mesh(new THREE.SphereGeometry(10, 14, 10), hullMat);
  pod.position.set(24, 8, 0);
  g.add(pod);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(2, 22, 12),
    new THREE.MeshStandardMaterial({ color: 0x39415a, roughness: 0.9, metalness: 0.4 }));
  fin.position.set(-20, -4, 0);
  g.add(fin);
  const light = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff6e6e }));
  light.position.set(10, 12, 6);
  g.add(light);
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

export function resizeRenderer(world) {
  world.camera.aspect = window.innerWidth / window.innerHeight;
  world.camera.updateProjectionMatrix();
  world.renderer.setSize(window.innerWidth, window.innerHeight);
}
