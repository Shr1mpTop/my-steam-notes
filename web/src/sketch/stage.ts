import * as THREE from "three";
import { inkBurst } from "./confetti";

/* ────────────────────────────────────────────────────────────
 * FOREGROUND 3D BOARD — the rope is PURE PHYSICS:
 *   • ONE chain of verlet particles anchored by a handful of
 *     nails (one per two bands, alternating edges). NO prescribed
 *     path — gravity + distance constraints decide the shape.
 *   • 3D paperclips ride the sagging rope at each note top.
 *   • key light from behind the camera → shadows project onto
 *     the board behind (ShadowMaterial catcher).
 *   • a wire-pulse wave lights the chain when new events land.
 * World units = CSS px; the ortho camera maps 1:1 to the viewport.
 * ──────────────────────────────────────────────────────────── */

let stageTint: ((theme: string) => void) | null = null;

/** flip the furniture materials for the active theme (paper/txt/forest/pixel) */
export function setStageTheme(theme: string): void {
  stageTint?.(theme);
}

const COL_ROPE = new THREE.Color("#6e5f3d");
const COL_ROPE_TXT = new THREE.Color("#3fff7f");
const COL_CLIP = new THREE.Color("#8f949c");
const COL_CLIP_TXT = new THREE.Color("#94ffbb");
/* forest: the rope becomes a living vine, nails sink into wooden stakes,
   clips curl into green tendrils, dust turns to drifting spores */
const COL_VINE = new THREE.Color("#436b3a");
const COL_STAKE = new THREE.Color("#6b5232");
const COL_STAKE_TIP = new THREE.Color("#8a6c42");
const COL_TENDRIL = new THREE.Color("#55803f");
const CLIP_MAT = new THREE.MeshStandardMaterial({ color: COL_CLIP.clone(), metalness: 0.85, roughness: 0.35 });
const COL_NAIL = new THREE.Color("#4a4038");

/** paperclip wire path in local space; origin hangs on the rope,
 *  legs run down across the note top ("piercing" the paper) */
function clipWirePoints(scale: number): THREE.Vector3[] {
  const p: [number, number][] = [
    [0, 0], [9, -2], [9, 14], [-7, 14], [-7, -4], [-2, -4], [-2, 8], [3, 6],
  ];
  return p.map(([x, y]) => new THREE.Vector3(x * scale, -y * scale, 0));
}

function makeClipMesh(scale: number, mat: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(clipWirePoints(scale), false, "catmullrom", 0.4);
  const geo = new THREE.TubeGeometry(curve, 40, 1.7 * scale, 8, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/** one nail: shaft pointing out of the board (+z) + a head disc */
function makeNailMesh(crt: boolean): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.6, 14, 10),
    new THREE.MeshStandardMaterial({ color: COL_NAIL.clone(), metalness: 0.7, roughness: 0.5 }),
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -6;
  shaft.castShadow = true;
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(4.6, 4.6, 2.4, 12),
    new THREE.MeshStandardMaterial({ color: COL_NAIL.clone().multiplyScalar(1.35), metalness: 0.6, roughness: 0.45 }),
  );
  head.rotation.x = Math.PI / 2;
  head.position.z = -1;
  head.castShadow = true;
  g.add(shaft, head);
  (shaft.material as THREE.MeshStandardMaterial).color.set(crt ? "#2f9d63" : "#4a4038");
  (head.material as THREE.MeshStandardMaterial).color.set(crt ? "#7dff9e" : "#645a4e");
  return g;
}

export function attachStage(canvas: HTMLCanvasElement): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -600, 600);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  // shadow catcher behind everything — only the projected shadows render
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({ opacity: 0.12 }),
  );
  catcher.position.z = -160;
  catcher.scale.set(120, 120, 1);
  catcher.receiveShadow = true;
  scene.add(catcher);

  scene.add(new THREE.AmbientLight(0xfff8ec, 1.05));
  const key = new THREE.DirectionalLight(0xfff2d8, 1.25);
  key.position.set(-60, -80, 520); // near the camera axis → hugging shadows
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  key.shadow.camera.left = -1600;
  key.shadow.camera.right = 1600;
  key.shadow.camera.top = 1600;
  key.shadow.camera.bottom = -1600;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 2400;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35);
  fill.position.set(300, -200, 400);
  scene.add(fill);

  // the rope + nails live in a group that shifts with scroll
  const deskGroup = new THREE.Group();
  scene.add(deskGroup);

  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TUBE_SEG = 240;
  const TUBE_RAD = 6;
  const SEG_R = 2.0;
  const GRAV = 1500;
  const DAMP = 0.988;
  const ITER = 6;
  const SLACK = 1.12; // 22% extra length — gravity decides how it hangs

  /* ── wire pulse: a one-shot ink signal along the chain. WireBand
     dispatches sketch-wire-pulse on genuinely new events. ── */
  const PULSE_DUR = 1500;
  const PULSE_SPAN_PX = 700;
  const ringCore = new Float32Array(TUBE_SEG + 1);
  const ringHalo = new Float32Array(TUBE_SEG + 1);
  let pulseT0 = -1;
  let pulseI0 = 0.2;
  let pulseSpanF = 0.12;
  let pulseK1 = 4000;
  let pulseK2 = 1000;

  const onWirePulse = () => {
    if (REDUCED_MOTION) return;
    if (!phys) return;
    const row = document.querySelector<HTMLElement>('[data-band="02"] .band-row');
    if (!row) return;
    const r = row.getBoundingClientRect();
    const ax = r.left + Math.min(r.width * 0.32, 420);
    const ay = r.top + window.scrollY - 24;
    let bi = 0, bd = Infinity;
    for (let i = 0; i < phys.n; i++) {
      const dx = phys.px[i] - ax;
      const dy = phys.py[i] - ay;
      const d = dx * dx + dy * dy * 0.5;
      if (d < bd) { bd = d; bi = i; }
    }
    let arc = 0;
    for (let i = 0; i < phys.n - 1; i++) arc += phys.rest[i];
    pulseI0 = bi / (phys.n - 1);
    pulseSpanF = Math.min(0.5, Math.max(0.05, PULSE_SPAN_PX / arc));
    const sigC = pulseSpanF / 5;
    const sigH = pulseSpanF / 2.2;
    pulseK1 = 1 / (2 * sigC * sigC);
    pulseK2 = 1 / (2 * sigH * sigH);
    pulseT0 = performance.now();
  };
  window.addEventListener("sketch-wire-pulse", onWirePulse);
  const onTheme = (e: Event) => applyTheme(String((e as CustomEvent<string>).detail));
  window.addEventListener("sketch-theme", onTheme);

  const ROPE_MAT = new THREE.MeshStandardMaterial({ color: COL_ROPE.clone(), roughness: 0.88 });
  const NAIL_MAT = new THREE.MeshStandardMaterial({ color: COL_NAIL.clone(), metalness: 0.7, roughness: 0.5 });
  const NAIL_HEAD_MAT = new THREE.MeshStandardMaterial({ color: COL_NAIL.clone().multiplyScalar(1.35), metalness: 0.6, roughness: 0.45 });

  // drift dust (foreground motes)
  const dustN = 90;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4000;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 3000;
    dustPos[i * 3 + 2] = -30 + Math.random() * 20;
  }

  /* ── pixel dungeon voxels: flat-shaded cubes with dark outlines — the
     organic rope furniture hides in the pixel theme and these bob in ── */
  const VOXEL_COLORS = [0x55e07a, 0xf0c848, 0x58b8e8, 0xf07060, 0xa878f0];
  const voxelGeo = new THREE.BoxGeometry(1, 1, 1);
  const voxelEdges = new THREE.EdgesGeometry(voxelGeo);
  const voxelMats = VOXEL_COLORS.map((c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.88 }));
  const voxelLineMat = new THREE.LineBasicMaterial({ color: 0x0b0916 });
  const voxelGroup = new THREE.Group();
  voxelGroup.visible = false;
  scene.add(voxelGroup);
  const voxels: { mesh: THREE.Mesh; baseY: number; phase: number; spin: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const mesh = new THREE.Mesh(voxelGeo, voxelMats[i % voxelMats.length]);
    mesh.add(new THREE.LineSegments(voxelEdges, voxelLineMat));
    mesh.scale.setScalar(14 + Math.random() * 24);
    mesh.position.set((Math.random() - 0.5) * 1200, (Math.random() - 0.5) * 1500, -22 - Math.random() * 8);
    voxelGroup.add(mesh);
    voxels.push({ mesh, baseY: mesh.position.y, phase: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.005 });
  }

  /* ── pixel dungeon torch: a flickering warm point light the voxels bask in ── */
  const torch = new THREE.PointLight(0xff9a4a, 0, 480, 2);
  torch.position.set(180, 160, -6);
  scene.add(torch);

  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const DUST_MAT = new THREE.PointsMaterial({ color: 0x8d8672, size: 4, transparent: true, opacity: 0.35, sizeAttenuation: false });
  const dust = new THREE.Points(dustGeo, DUST_MAT);
  scene.add(dust);

  /* ── forest fireflies: 30 drifting embers, visible only in the forest —
     warm additive points wandering around the vine zone with a slow pulse ── */
  const FIREFLY_N = 30;
  const fireflyGeo = new THREE.BufferGeometry();
  const ffBase = new Float32Array(FIREFLY_N * 3);
  const ffPhase = new Float32Array(FIREFLY_N);
  for (let i = 0; i < FIREFLY_N; i++) {
    ffBase[i * 3] = (Math.random() - 0.5) * 1300;
    ffBase[i * 3 + 1] = (Math.random() - 0.5) * 1900;
    ffBase[i * 3 + 2] = -18 - Math.random() * 14;
    ffPhase[i] = Math.random() * Math.PI * 2;
  }
  fireflyGeo.setAttribute("position", new THREE.BufferAttribute(ffBase.slice(), 3));
  const FIREFLY_MAT = new THREE.PointsMaterial({
    color: 0xd8ffa0, size: 6, transparent: true, opacity: 0.8,
    sizeAttenuation: false, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const fireflies = new THREE.Points(fireflyGeo, FIREFLY_MAT);
  fireflies.visible = false;
  scene.add(fireflies);

  // THEME tint — one palette flipper for every theme the UI can pick
  const applyTheme = (name: string) => {
    const txt = name === "txt";
    const forest = name === "forest" || name === "night";
    const night = name === "night";
    const pixel = name === "pixel";
    ROPE_MAT.color.copy(txt ? COL_ROPE_TXT : forest ? COL_VINE : COL_ROPE);
    NAIL_MAT.color.copy(txt ? new THREE.Color("#38cd7e") : forest ? COL_STAKE : COL_NAIL);
    NAIL_HEAD_MAT.color.copy(
      txt
        ? new THREE.Color("#a4ffc4")
        : forest
          ? COL_STAKE_TIP
          : COL_NAIL.clone().multiplyScalar(1.35),
    );
    CLIP_MAT.color.copy(txt ? COL_CLIP_TXT : forest ? COL_TENDRIL : COL_CLIP);
    DUST_MAT.color.set(txt ? 0x5cf09e : forest ? (night ? 0x6fae5c : 0xaac49a) : 0x8d8672);
    fireflies.visible = forest;
    // night: the fireflies finally glow against the dark moss
    FIREFLY_MAT.color.set(night ? 0xeaffd0 : 0xd8ffa0);
    FIREFLY_MAT.opacity = night ? 0.95 : 0.8;
    FALL_MAT.color.set(night ? 0xd8ffc0 : 0xffffff);
    voxelGroup.visible = pixel;
    torch.intensity = pixel ? 2.4 : 0;
    fallGroup.visible = forest && !REDUCED_MOTION;
    if (fallGroup.visible) for (const l of falling) l.spread = false;
    // the organic rope furniture hides in the pixel dungeon
    if (ropeGroup) ropeGroup.visible = !pixel;
    for (const c of clipAnchors) c.mesh.visible = !pixel;
    dust.visible = !pixel;
    deskProps.visible = !pixel && window.innerWidth > 900;
    bottleMat.color.set(txt ? 0x0c3a24 : forest ? 0x1e3a2a : 0x23262e);
    capMat.color.set(txt ? 0x0a2a18 : forest ? 0x14291c : 0x0f1116);
    pencilMat.color.set(txt ? 0x0c4a2a : forest ? 0x5a7a3e : 0xe8b83a);
    pencilWoodMat.color.set(txt ? 0x0a2a18 : forest ? 0x3a5a3a : 0xd8c8a8);
    weightMat.color.set(txt ? 0x0c3a24 : forest ? 0x24422e : 0x3a4a5a);
    // night: faint phosphor edge-glow so the props read on dark moss
    const glow = night ? 0x143a1c : 0x000000;
    bottleMat.emissive.set(glow);
    capMat.emissive.set(glow);
    pencilMat.emissive.set(night ? 0x1a3a20 : 0x000000);
    weightMat.emissive.set(glow);
    // canopy: build once, then re-play the staggered sprout on every entry
    if (forest) {
      if (!leafGroup) buildLeaves();
      if (leafGroup) {
        leafGroup.visible = true;
        const now = performance.now();
        leaves.forEach((l, i) => {
          l.growAt = now + (REDUCED_MOTION ? 0 : i * 55 + Math.random() * 160);
        });
      }
    } else if (leafGroup) {
      leafGroup.visible = false;
    }
  };
  stageTint = applyTheme;

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  /* ── the ONE rope, PURE PHYSICS: no prescribed path. Nails (one per
     two bands, alternating edges) anchor the chain; verlet particles +
     gravity + distance constraints decide everything else. ── */
  let ropeGroup: THREE.Group | null = null;
  let ropeMesh: THREE.Mesh | null = null;
  type Phys = {
    px: Float32Array; py: Float32Array;
    ox: Float32Array; oy: Float32Array;
    rest: Float32Array;
    pins: Set<number>;
    n: number;
  };
  let phys: Phys | null = null;

  let layoutKey = "";
  const buildRope = () => {
    const rows = [...document.querySelectorAll<HTMLElement>(".section .band-row")];
    if (rows.length === 0) return;
    const vw = window.innerWidth;
    const rects = rows.map((el) => el.getBoundingClientRect());
    const docTop = (r: DOMRect) => r.top + window.scrollY;
    // rebuild gate: only real layout changes re-initialize the physics —
    // bucketed doc tops + count only (width/innerHeight jitter with the
    // scrollbar and would snap the settled rope every sync)
    const key = rows.length + "|" + rows.map((el) => {
      const r = el.getBoundingClientRect();
      return Math.round((r.top + window.scrollY) / 14);
    }).join(",");
    if (key === layoutKey) return;
    layoutKey = key;
    const pageH = (document.querySelector<HTMLElement>("#root")?.offsetHeight ?? 1e9) - 30;

    // nails: every OTHER band row, alternating edges — few kinks, long
    // graceful sags between (the old 2-per-band layout zigzagged too much)
    const anchors: [number, number][] = [];
    for (let i = 0; i < rects.length; i += 2) {
      const r = rects[i];
      const y = docTop(r) - 10;
      if (y > pageH) break;
      const left = (i / 2) % 2 === 0;
      anchors.push([
        left ? Math.max(60, r.left + vw * 0.05) : Math.min(vw - 60, r.right - vw * 0.05),
        y,
      ]);
    }

    // chain: straight polylines between consecutive anchors, resampled
    const path: [number, number][] = [];
    for (let i = 0; i < anchors.length; i++) {
      if (i > 0) {
        const [ax, ay] = anchors[i - 1];
        const [bx, by] = anchors[i];
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          path.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
        }
      } else {
        path.push(anchors[0]);
      }
    }
    const segLens: number[] = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      segLens.push(d); total += d;
    }
    const n = Math.max(80, Math.min(360, Math.round(total / 40)));
    const stepLen = total / (n - 1);
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    let segI = 0, segAcc = 0;
    for (let i = 0; i < n; i++) {
      const target = i * stepLen;
      while (segI < segLens.length - 1 && segAcc + segLens[segI] < target) { segAcc += segLens[segI]; segI++; }
      const t = segLens[segI] > 0 ? (target - segAcc) / segLens[segI] : 0;
      px[i] = path[segI][0] + (path[segI + 1][0] - path[segI][0]) * t;
      py[i] = path[segI][1] + (path[segI + 1][1] - path[segI][1]) * t;
    }
    // pins: the particle nearest each anchor, SNAPPED onto the nail so the
    // rope's kink lands exactly on it (a real wrap, not a near-miss)
    const pins = new Set<number>();
    const nailMeta: { idx: number; x: number; y: number }[] = [];
    for (const [ax, ay] of anchors) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < n; i++) {
        const d = (px[i] - ax) * (px[i] - ax) + (py[i] - ay) * (py[i] - ay);
        if (d < bd) { bd = d; bi = i; }
      }
      pins.add(bi);
      px[bi] = ax; py[bi] = ay; // snap: the kink sits ON the nail
      nailMeta.push({ idx: bi, x: ax, y: ay });
    }
    // rest: recomputed AFTER the snap — the spans between nails carry the
    // slack, gravity turns it into hang
    const rest = new Float32Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      rest[i] = Math.hypot(px[i + 1] - px[i], py[i + 1] - py[i]) * SLACK;
    }
    phys = { px, py, ox: px.slice(), oy: py.slice(), rest, pins, n };

    // tube topology once — the position attribute is rewritten per frame
    const vcount = (TUBE_SEG + 1) * TUBE_RAD;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vcount * 3), 3));
    const idx = new Uint32Array(TUBE_SEG * TUBE_RAD * 6);
    let k = 0;
    for (let i = 0; i < TUBE_SEG; i++) {
      for (let j = 0; j < TUBE_RAD; j++) {
        const a = i * TUBE_RAD + j;
        const b = i * TUBE_RAD + ((j + 1) % TUBE_RAD);
        const cc = (i + 1) * TUBE_RAD + j;
        const dd = (i + 1) * TUBE_RAD + ((j + 1) % TUBE_RAD);
        idx[k++] = a; idx[k++] = cc; idx[k++] = b;
        idx[k++] = b; idx[k++] = cc; idx[k++] = dd;
      }
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    if (ropeGroup) {
      deskGroup.remove(ropeGroup);
      ropeGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    ropeGroup = new THREE.Group();
    ropeMesh = new THREE.Mesh(geo, ROPE_MAT);
    ropeMesh.castShadow = true;
    ropeGroup.add(ropeMesh);
    for (const nm of nailMeta) {
      const nail = makeNailMesh(document.documentElement.dataset.theme === "txt");
      nail.position.set(nm.x - vw / 2, window.innerHeight / 2 - nm.y, -4);
      ropeGroup.add(nail);
    }
    // the ink bottle stands in the empty band-head rule area, right of the
    // chapter title (narrow screens hide it — it would cover text there);
    // the pencil and paperweight lie along the same rule line
    if (nailMeta.length > 0 && window.innerWidth > 900) {
      placeBottle(nailMeta[0].x + 380, nailMeta[0].y + 6);
      placePencil(nailMeta[0].x + 500, nailMeta[0].y + 9);
      placeWeight(nailMeta[0].x + 600, nailMeta[0].y + 2);
    }
    deskGroup.add(ropeGroup);
  };

  /** verlet step + distance constraints + rewrite the tube vertices */
  const stepRope = (dt: number, t: number) => {
    if (!phys || !ropeMesh) return;
    const { px, py, ox, oy, rest, pins, n } = phys;
    const dt2 = Math.min(dt, 1 / 30) * Math.min(dt, 1 / 30);
    for (let i = 0; i < n; i++) {
      if (i === grabIdx) { // the grabbed particle rides the pointer
        px[i] = grabX; py[i] = grabY;
        ox[i] = grabX; oy[i] = grabY;
        continue;
      }
      if (pins.has(i)) continue;
      const nx = px[i] + (px[i] - ox[i]) * DAMP;
      const ny = py[i] + (py[i] - oy[i]) * DAMP + GRAV * dt2;
      ox[i] = px[i]; oy[i] = py[i];
      px[i] = nx; py[i] = ny;
    }
    for (let it = 0; it < ITER; it++) {
      for (let i = 0; i < n - 1; i++) {
        const dx = px[i + 1] - px[i];
        const dy = py[i + 1] - py[i];
        const d = Math.hypot(dx, dy) || 1e-6;
        const diff = (d - rest[i]) / d;
        const w0 = pins.has(i) || i === grabIdx ? 0 : 1;
        const w1 = pins.has(i + 1) ? 0 : 1;
        const sw = w0 + w1;
        if (sw === 0) continue;
        px[i] += dx * diff * (w0 / sw);
        py[i] += dy * diff * (w0 / sw);
        px[i + 1] -= dx * diff * (w1 / sw);
        py[i + 1] -= dy * diff * (w1 / sw);
      }
    }
    // rewrite the tube vertices along the hanging chain
    const geo = ropeMesh.geometry as THREE.BufferGeometry;
    const attr = geo.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const colAttr = geo.getAttribute("color") as THREE.BufferAttribute | undefined;
    const colArr = colAttr ? (colAttr.array as Float32Array) : null;
    const vw = window.innerWidth;
    const ringPt = (ringI: number): [number, number] => {
      const f = (ringI / TUBE_SEG) * (n - 1);
      const i = Math.min(n - 2, Math.floor(f));
      const t = f - i;
      return [px[i] + (px[i + 1] - px[i]) * t, py[i] + (py[i + 1] - py[i]) * t];
    };
    const tangX = new Float32Array(TUBE_SEG + 1);
    const tangY = new Float32Array(TUBE_SEG + 1);
    for (let i = 0; i <= TUBE_SEG; i++) {
      const [ax, ay] = ringPt(Math.max(0, i - 1));
      const [bx, by] = ringPt(Math.min(TUBE_SEG, i + 1));
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      tangX[i] = dx / len; tangY[i] = dy / len;
    }
    // the wire pulse: a lit arc fades over PULSE_DUR from its anchor
    let pulseOn = false;
    let pulseReset = false;
    if (pulseT0 >= 0) {
      const age = t - pulseT0;
      if (age > PULSE_DUR) {
        pulseT0 = -1;
        pulseReset = true;
      } else {
        const k = age / PULSE_DUR;
        const env = k < 0.15 ? k / 0.15 : k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.4) : 1;
        const center = pulseI0 + (k * k * (3 - 2 * k)) * pulseSpanF;
        for (let i = 0; i <= TUBE_SEG; i++) {
          const d = i / TUBE_SEG - center;
          ringCore[i] = env * Math.exp(-d * d * pulseK1);
          ringHalo[i] = env * Math.exp(-d * d * pulseK2);
        }
        pulseOn = true;
      }
    }
    if (pulseReset && colArr) {
      colArr.fill(1);
      if (colAttr) colAttr.needsUpdate = true;
    }
    let nX = 0, nY = 1;
    for (let i = 0; i <= TUBE_SEG; i++) {
      const dot = nX * tangX[i] + nY * tangY[i];
      nX -= dot * tangX[i]; nY -= dot * tangY[i];
      const len = Math.hypot(nX, nY) || 1;
      nX /= len; nY /= len;
      const [cx, cy] = ringPt(i);
      const wx = cx - vw / 2;
      const wy = window.innerHeight / 2 - cy;
      const bX = -tangY[i], bY = tangX[i];
      const bC = pulseOn ? ringCore[i] : 0;
      const bH = pulseOn ? ringHalo[i] : 0;
      const rr = SEG_R * (1 + 2.2 * bC + 0.7 * bH);
      for (let j = 0; j < TUBE_RAD; j++) {
        const th = (j / TUBE_RAD) * Math.PI * 2;
        const co = Math.cos(th), si = Math.sin(th);
        const o = (i * TUBE_RAD + j) * 3;
        arr[o] = wx + (nX * co + bX * si) * rr;
        arr[o + 1] = wy + (nY * co + bY * si) * rr;
        arr[o + 2] = si * rr * 0.9;
        if (colArr && pulseOn) {
          const g = Math.min(1, 0.55 + bC * 1.6 + bH * 0.5);
          const ho = i * TUBE_RAD + j;
          colArr[ho * 4] = 0.16 + g * 0.5;
          colArr[ho * 4 + 1] = g;
          colArr[ho * 4 + 2] = g * 0.62;
        }
      }
    }
    attr.needsUpdate = true;
    if (colAttr && pulseOn) colAttr.needsUpdate = true;
    geo.computeVertexNormals();
  };

  /** the rope's doc-space y at a given x (nearest particle) —
      the paperclips hook onto the real sagged rope */
  const ropeYAt = (docX: number, nearDocY: number): number | null => {
    if (!phys) return null;
    let bi = -1, bd = Infinity;
    for (let i = 0; i < phys.n; i++) {
      const dx = phys.px[i] - docX;
      const dy = phys.py[i] - nearDocY;
      const d = dx * dx * 4 + dy * dy * 0.35;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi >= 0 ? phys.py[bi] : null;
  };

  /* ── forest canopy: leaves sprout along the vine, staggered — the
     "vegetation grows" animation. Leaves read their rope particle every
     frame, so they ride the sag; growth replays on every forest entry. ── */
  const leafCanvas = document.createElement("canvas");
  leafCanvas.width = 32;
  leafCanvas.height = 32;
  {
    const g = leafCanvas.getContext("2d")!;
    g.translate(16, 16);
    g.fillStyle = "#4e8a3c";
    g.beginPath();
    g.moveTo(0, -13);
    g.quadraticCurveTo(11, -3, 0, 13);
    g.quadraticCurveTo(-11, -3, 0, -13);
    g.fill();
    g.fillStyle = "#6aa848";
    g.beginPath();
    g.moveTo(0, -13);
    g.quadraticCurveTo(11, -3, 0, 13);
    g.closePath();
    g.fill();
    g.strokeStyle = "#2e5427";
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(0, 12);
    g.stroke();
  }
  const leafTex = new THREE.CanvasTexture(leafCanvas);
  const LEAF_MAT = new THREE.MeshBasicMaterial({
    map: leafTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    opacity: 0.94,
  });
  type LeafA = { mesh: THREE.Mesh; pi: number; ox: number; oy: number; rot: number; size: number; phase: number; growAt: number };
  let leafGroup: THREE.Group | null = null;
  let leaves: LeafA[] = [];
  /* ── forest leaf-fall: a handful of leaves drift down the viewport,
     swaying as they go — they respawn above the frame and cycle forever ── */
  const fallGroup = new THREE.Group();
  fallGroup.visible = false;
  scene.add(fallGroup);
  const FALL_MAT = new THREE.MeshBasicMaterial({
    map: leafTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.9,
  });
  const falling: { mesh: THREE.Mesh; baseX: number; speed: number; phase: number; spread: boolean }[] = [];
  for (let i = 0; i < 7; i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), FALL_MAT);
    mesh.scale.setScalar(10 + Math.random() * 8);
    mesh.position.z = -14 - Math.random() * 6;
    mesh.rotation.z = Math.random() * Math.PI;
    fallGroup.add(mesh);
    falling.push({ mesh, baseX: (Math.random() - 0.5) * 1300, speed: 26 + Math.random() * 24, phase: Math.random() * Math.PI * 2, spread: false });
  }
  const buildLeaves = () => {
    if (leafGroup) {
      scene.remove(leafGroup);
      leafGroup = null;
      leaves = [];
    }
    if (!phys) return;
    leafGroup = new THREE.Group();
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 4; i < phys.n - 4; i += 5) {
      const j = Math.min(phys.n - 1, i + 1);
      const dx = phys.px[j] - phys.px[i];
      const dy = phys.py[j] - phys.py[i];
      const len = Math.hypot(dx, dy) || 1;
      const side = (i / 5) % 2 === 0 ? 1 : -1;
      // perpendicular to the vine stem, alternating sides
      const ox = (-dy / len) * side * 9;
      const oy = (dx / len) * side * 9;
      const mesh = new THREE.Mesh(geo, LEAF_MAT);
      const size = 12 + Math.random() * 9;
      mesh.rotation.z = Math.atan2(dy, dx) + (side > 0 ? 0.7 : Math.PI - 0.7);
      mesh.position.z = 2 + Math.random() * 3;
      mesh.scale.setScalar(0.001);
      leafGroup.add(mesh);
      leaves.push({ mesh, pi: i, ox, oy, rot: mesh.rotation.z, size, phase: Math.random() * Math.PI * 2, growAt: Number.POSITIVE_INFINITY });
    }
    scene.add(leafGroup);
  };

  /* ── paper furniture: an ink bottle standing near the first nail —
     document-anchored like the rope, tinted per theme, hidden in pixel ── */
  const deskProps = new THREE.Group();
  deskProps.visible = false;
  scene.add(deskProps);
  const bottleMat = new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: 0.35, roughness: 0.5 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0f1116, metalness: 0.6, roughness: 0.4 });
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 36, 14), bottleMat);
  bottleBody.position.set(0, 18, -6);
  bottleBody.castShadow = true;
  const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 9, 12), bottleMat);
  bottleNeck.position.set(0, 40, -6);
  const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 6, 12), capMat);
  bottleCap.position.set(0, 46, -6);
  bottleCap.castShadow = true;
  deskProps.add(bottleBody, bottleNeck, bottleCap);
  const placeBottle = (x: number, y: number) => {
    bottleBody.position.x = x - window.innerWidth / 2;
    bottleNeck.position.x = x - window.innerWidth / 2;
    bottleCap.position.x = x - window.innerWidth / 2;
    bottleBody.position.y = window.innerHeight / 2 - y + 18;
    bottleNeck.position.y = window.innerHeight / 2 - y + 40;
    bottleCap.position.y = window.innerHeight / 2 - y + 46;
  };

  /* pencil: hexagonal barrel + wood tip + graphite, lying on the rule line */
  const pencilMat = new THREE.MeshStandardMaterial({ color: 0xe8b83a, metalness: 0.15, roughness: 0.6 });
  const pencilWoodMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a8, metalness: 0.1, roughness: 0.7 });
  const pencilLeadMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
  const pencilGroup = new THREE.Group();
  pencilGroup.rotation.z = Math.PI / 2;
  const pencilBarrel = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 52, 6), pencilMat);
  pencilBarrel.castShadow = true;
  const pencilTip = new THREE.Mesh(new THREE.ConeGeometry(4.5, 12, 6), pencilWoodMat);
  pencilTip.position.y = -32;
  pencilTip.rotation.x = Math.PI;
  const pencilLead = new THREE.Mesh(new THREE.ConeGeometry(1.6, 5, 6), pencilLeadMat);
  pencilLead.position.y = -40;
  pencilLead.rotation.x = Math.PI;
  pencilGroup.add(pencilBarrel, pencilTip, pencilLead);
  deskProps.add(pencilGroup);

  /* glass paperweight: a squashed translucent sphere */
  const weightMat = new THREE.MeshStandardMaterial({ color: 0x3a4a5a, metalness: 0.3, roughness: 0.25, transparent: true, opacity: 0.82 });
  const paperweight = new THREE.Mesh(new THREE.SphereGeometry(14, 18, 14), weightMat);
  paperweight.scale.set(1, 0.62, 1);
  paperweight.castShadow = true;
  deskProps.add(paperweight);

  const placePencil = (x: number, y: number) => {
    pencilGroup.position.set(x - window.innerWidth / 2 - 20, window.innerHeight / 2 - y + 9, -5);
  };
  const placeWeight = (x: number, y: number) => {
    paperweight.position.set(x - window.innerWidth / 2, window.innerHeight / 2 - y - 3, -5);
  };

  /* ── 3D paperclips: one per note / cover card ── */
  type ClipA = { el: HTMLElement; mesh: THREE.Mesh; cx: number; nearDocY: number; pi: number; baseZ: number; swayZ: number; shakeZ: number };
  const clipAnchors: ClipA[] = [];
  const clipEls = () => [...document.querySelectorAll<HTMLElement>(".note, .cover-note")];
  const syncClips = () => {
    const els = clipEls();
    for (const el of els) {
      let c = clipAnchors.find((x) => x.el === el);
      const rect = el.getBoundingClientRect();
      if (!c) {
        const mesh = makeClipMesh(1, CLIP_MAT);
        const baseZ = (parseFloat(el.dataset.rot || "0") || 0) * (Math.PI / 180);
        mesh.rotation.z = baseZ;
        mesh.position.z = 6;
        scene.add(mesh);
        c = { el, mesh, cx: 0, nearDocY: 0, pi: 0, baseZ, swayZ: 0, shakeZ: 0 };
        clipAnchors.push(c);
      }
      c.cx = rect.left + rect.width / 2;
      c.nearDocY = rect.top + window.scrollY - 10;
      c.mesh.position.x = c.cx - window.innerWidth / 2;
      // chain fraction for the wire-pulse shake
      if (phys) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < phys.n; i++) {
          const dx = phys.px[i] - c.cx;
          const dy = phys.py[i] - c.nearDocY;
          const d = dx * dx * 4 + dy * dy * 0.35;
          if (d < bd) { bd = d; bi = i; }
        }
        c.pi = bi;
      }
    }
    for (let i = clipAnchors.length - 1; i >= 0; i--) {
      if (!els.includes(clipAnchors[i].el)) {
        scene.remove(clipAnchors[i].mesh);
        clipAnchors[i].mesh.geometry.dispose();
        clipAnchors.splice(i, 1);
      }
    }
  };

  const syncDesk = () => {
    buildRope();
    syncClips();
    applyTheme(document.documentElement.dataset.theme ?? "paper");
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
    deskProps.position.y = window.scrollY;
  };

  /* rope grab: pointer down near the rope pins the nearest particle to the
     cursor; release springs it back (a held flick throws an ink burst) */
  let grabIdx = -1;
  let grabX = 0;
  let grabY = 0;
  let grabT0 = 0;
  const INTERACTIVE = "a, button, input, textarea, .dossier, .band-rail";
  const onGrabDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    if (!phys) return;
    const docX = e.clientX;
    const docY = e.clientY + window.scrollY;
    let bi = -1, bd = Infinity;
    for (let i = 0; i < phys.n; i++) {
      const dx = phys.px[i] - docX;
      const dy = phys.py[i] - docY;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi >= 0 && bd < 110 * 110) {
      grabIdx = bi; grabX = docX; grabY = docY; grabT0 = performance.now();
    }
  };
  const onGrabMove = (e: PointerEvent) => {
    if (grabIdx < 0) return;
    grabX = e.clientX; grabY = e.clientY + window.scrollY;
  };
  const onGrabUp = (e: PointerEvent) => {
    if (grabIdx < 0) return;
    if (performance.now() - grabT0 > 140) inkBurst(e.clientX, e.clientY, 12);
    grabIdx = -1;
  };
  window.addEventListener("pointerdown", onGrabDown);
  window.addEventListener("pointermove", onGrabMove);
  window.addEventListener("pointerup", onGrabUp);

  let raf = 0;
  let lastSync = 0;
  let lastT = 0;
  let scrollDirty = true;
  let activity = 0;
  let activityTarget = 0;
  let dustRot = 0;
  const onActivity = (e: Event) => {
    activityTarget = Math.max(0, Math.min(1, Number((e as CustomEvent<number>).detail) || 0));
  };
  window.addEventListener("sketch-activity", onActivity);
  const onScrollSync = () => {
    scrollDirty = true;
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
    deskProps.position.y = window.scrollY;
  };
  window.addEventListener("scroll", onScrollSync, { passive: true });

  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (scrollDirty || t - lastSync > 1200) {
      scrollDirty = false;
      lastSync = t;
      try {
        syncDesk();
      } catch (e) {
        (window as unknown as { __stageErr?: string }).__stageErr = String(e);
        scrollDirty = true;
      }
    }
    // REAL gravity: verlet step + tube rewrite every frame
    const dt = lastT ? Math.min((t - lastT) / 1000, 1 / 30) : 1 / 60;
    lastT = t;
    stepRope(dt, t);
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
    deskProps.position.y = window.scrollY;
    for (let i = 0; i < clipAnchors.length; i++) {
      const c = clipAnchors[i];
      // idle micro-sway integrated explicitly so the wire-pulse shake
      // coexists without accumulating rotation error
      c.swayZ += Math.sin(t / 1500 + i) * 0.0006;
      // wire pulse shakes clips near its path
      let bump = 0;
      if (pulseT0 >= 0 && phys && phys.n > 1) {
        const ringF = (c.pi / (phys.n - 1)) * TUBE_SEG;
        const ri = Math.max(0, Math.min(TUBE_SEG, Math.round(ringF)));
        const raw = ringCore[ri];
        bump = raw > 0.12 ? raw : 0;
      }
      c.shakeZ = bump * 0.087 * Math.sin(t / 45 + i * 1.7);
      c.mesh.rotation.z = c.baseZ + c.swayZ + c.shakeZ;
      // ride the sagging rope
      const ropeY = ropeYAt(c.cx, c.nearDocY);
      if (ropeY != null) {
        c.mesh.position.y = window.innerHeight / 2 - (ropeY - window.scrollY) - 4 - bump * 2;
      }
    }
    // vine leaves: track their rope particle, sway gently, grow in
    if (leafGroup && leafGroup.visible && phys) {
      const now = performance.now();
      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        const g = Math.min(1, Math.max(0, (now - l.growAt) / 650));
        const eased = 1 - Math.pow(1 - g, 3);
        l.mesh.scale.setScalar(Math.max(0.001, l.size * (REDUCED_MOTION ? 1 : eased)));
        if (g <= 0) continue;
        l.mesh.position.x = phys.px[l.pi] - window.innerWidth / 2 + l.ox;
        l.mesh.position.y = window.innerHeight / 2 - phys.py[l.pi] + l.oy;
        l.mesh.rotation.z = l.rot + (REDUCED_MOTION ? 0 : Math.sin(t / 900 + l.phase) * 0.14);
      }
    }
    // forest fireflies: slow wander + breathing pulse (static under RM)
    if (fireflies.visible) {
      const arr = fireflyGeo.getAttribute("position").array as Float32Array;
      if (REDUCED_MOTION) {
        for (let i = 0; i < FIREFLY_N; i++) {
          arr[i * 3] = ffBase[i * 3];
          arr[i * 3 + 1] = ffBase[i * 3 + 1];
        }
        FIREFLY_MAT.opacity = 0.6;
      } else {
        for (let i = 0; i < FIREFLY_N; i++) {
          arr[i * 3] = ffBase[i * 3] + Math.sin(t / 2400 + ffPhase[i]) * 90;
          arr[i * 3 + 1] = ffBase[i * 3 + 1] + Math.sin(t / 3100 + ffPhase[i] * 1.7) * 130;
        }
        FIREFLY_MAT.opacity = 0.5 + Math.sin(t / 700) * 0.3;
      }
      fireflyGeo.getAttribute("position").needsUpdate = true;
    }
    // pixel dungeon voxels bob and spin; the torch flickers over them
    if (voxelGroup.visible) {
      for (const v of voxels) {
        v.mesh.position.y = v.baseY + (REDUCED_MOTION ? 0 : Math.sin(t / 2600 + v.phase) * 40);
        if (!REDUCED_MOTION) v.mesh.rotation.y += v.spin;
      }
      torch.intensity = REDUCED_MOTION ? 2.2 : 1.9 + Math.sin(t / 90) * 0.35 + Math.sin(t / 37) * 0.2;
    }
    // forest leaf-fall: drift down, sway, respawn at the top
    if (fallGroup.visible) {
      const vh = window.innerHeight;
      for (const l of falling) {
        if (!l.spread) {
          l.mesh.position.y = vh / 2 + 90 - falling.indexOf(l) * ((vh + 180) / falling.length);
          l.spread = true;
        }
        l.mesh.position.y -= l.speed * dt;
        l.mesh.position.x = l.baseX + Math.sin(t / 1300 + l.phase) * 70;
        l.mesh.rotation.z = Math.sin(t / 1100 + l.phase) * 0.7;
        if (l.mesh.position.y < -vh / 2 - 90) {
          l.baseX = (Math.random() - 0.5) * 1300;
          l.mesh.position.y = vh / 2 + 90;
        }
      }
    }
    // desk dust eases with the activity level
    activity += (activityTarget - activity) * Math.min(1, dt * 2.5);
    DUST_MAT.size = 3 + 2.8 * activity;
    DUST_MAT.opacity = REDUCED_MOTION ? 0.14 : 0.12 + 0.38 * activity;
    if (!REDUCED_MOTION) {
      dustRot += (0.006 + activity * 0.05) * dt;
      dust.rotation.z = dustRot;
    }
    renderer.render(scene, camera);
  };
  const onVis = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      lastSync = 0;
      scrollDirty = true;
      raf = requestAnimationFrame(tick);
    }
  };
  document.addEventListener("visibilitychange", onVis);
  raf = requestAnimationFrame(tick);
  window.addEventListener("load", () => { scrollDirty = true; });
  for (const ms of [1500, 4000, 8000]) {
    setTimeout(() => { scrollDirty = true; }, ms);
  }

  return () => {
    window.removeEventListener("resize", resize);
    window.removeEventListener("sketch-theme", onTheme);
    window.removeEventListener("sketch-wire-pulse", onWirePulse);
    window.removeEventListener("sketch-activity", onActivity);
    window.removeEventListener("pointerdown", onGrabDown);
    window.removeEventListener("pointermove", onGrabMove);
    window.removeEventListener("pointerup", onGrabUp);
    window.removeEventListener("scroll", onScrollSync);
    document.removeEventListener("visibilitychange", onVis);
    grabIdx = -1;
    cancelAnimationFrame(raf);
    if (ropeGroup) {
      deskGroup.remove(ropeGroup);
      ropeGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    for (const c of clipAnchors) {
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
    }
    CLIP_MAT.dispose();
    NAIL_MAT.dispose();
    NAIL_HEAD_MAT.dispose();
    dustGeo.dispose();
    catcher.geometry.dispose();
    ROPE_MAT.dispose();
    DUST_MAT.dispose();
  };
}
