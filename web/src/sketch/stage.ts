import * as THREE from "three";

/* ────────────────────────────────────────────────────────────
 * FOREGROUND 3D BOARD — a real 3D world in front of the notes:
 *   • ONE rope, Z-zigzagging from the top of the desk to the
 *     bottom, turning around NAILS pinned into the board at
 *     each band edge (gravity catenary in every horizontal run)
 *   • 3D paperclip meshes hooked over the rope at each note top,
 *     legs piercing down across the paper
 *   • key light from BEHIND THE CAMERA → rope/nail/clip shadows
 *     project onto the board behind (ShadowMaterial catcher)
 *   • scrolling slides the whole board down = the camera travels
 *     from the top band to the bottom
 * World units = CSS px; the ortho camera maps 1:1 to the viewport.
 * ──────────────────────────────────────────────────────────── */

let stageTint: ((on: boolean) => void) | null = null;

/** flip the furniture between paper-ink and phosphor (TEXT MODE) */
export function setStageTxtMode(on: boolean): void {
  stageTint?.(on);
}

const COL_ROPE = new THREE.Color("#6e5f3d");
const COL_ROPE_TXT = new THREE.Color("#3fff7f");
const COL_CLIP = new THREE.Color("#8f949c");
const COL_CLIP_TXT = new THREE.Color("#94ffbb");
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
  shaft.rotation.x = Math.PI / 2; // axis → +z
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
  // tint the nail head in CRT so it reads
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
  // ortho camera, 1 world unit = 1 CSS px, centred on the viewport
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -600, 600);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  // shadow catcher: transparent plane behind everything that only renders
  // the projected shadows of rope/nails/clips
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({ opacity: 0.12 }),
  );
  catcher.position.z = -160;
  catcher.scale.set(120, 120, 1);
  catcher.receiveShadow = true;
  scene.add(catcher);

  // LIGHT FROM BEHIND THE CAMERA (front-light) → shadows fall onto the
  // board behind, giving the flat page real depth
  scene.add(new THREE.AmbientLight(0xfff8ec, 1.05));
  const key = new THREE.DirectionalLight(0xfff2d8, 1.25);
  key.position.set(-60, -80, 520); // nearly parallel to the camera axis →
  // shadows land ~14px below their ropes (hugging), not 800px down the board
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

  // the ONE rope + nails live in a group that scrolls with the page
  const deskGroup = new THREE.Group();
  scene.add(deskGroup);

  /* ── BACK canvas: the 3D note cards + their board shadows.
     Each DOM note is backed by a real paper-card mesh (castShadow →
     the catcher paints its shadow on the board). The cards live in
     doc-space; a group shifts them by scrollY, same as the rope. ── */
  const backCv = document.createElement("canvas");
  backCv.className = "stage-back";
  document.body.appendChild(backCv);
  const rendererB = new THREE.WebGLRenderer({ canvas: backCv, antialias: true, alpha: true });
  rendererB.setPixelRatio(1);
  rendererB.shadowMap.enabled = true;
  rendererB.shadowMap.type = THREE.PCFSoftShadowMap;
  const sceneB = new THREE.Scene();
  const cameraB = new THREE.OrthographicCamera(-1, 1, 1, -1, -600, 600);
  cameraB.position.set(0, 0, 10);
  cameraB.lookAt(0, 0, 0);
  const catcherB = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({ opacity: 0.14 }),
  );
  catcherB.position.z = -160;
  catcherB.scale.set(120, 120, 1);
  catcherB.receiveShadow = true;
  sceneB.add(catcherB);
  sceneB.add(new THREE.AmbientLight(0xfff8ec, 1.15));
  const keyB = new THREE.DirectionalLight(0xfff2d8, 1.0);
  keyB.position.set(-80, -110, 520);
  keyB.castShadow = true;
  keyB.shadow.mapSize.set(1024, 1024);
  keyB.shadow.radius = 5;
  keyB.shadow.camera.left = -1600;
  keyB.shadow.camera.right = 1600;
  keyB.shadow.camera.top = 1600;
  keyB.shadow.camera.bottom = -1600;
  keyB.shadow.camera.near = 1;
  keyB.shadow.camera.far = 2400;
  sceneB.add(keyB);
  const deskGroupB = new THREE.Group();
  sceneB.add(deskGroupB);
  const CARD_MAT = new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.92, metalness: 0 });
  type CardA = { el: HTMLElement; mesh: THREE.Mesh };
  const cardAnchors: CardA[] = [];
  const cardEls = () => [...document.querySelectorAll<HTMLElement>(".note, .cover-note")];
  const syncCards = () => {
    const els = cardEls();
    for (const el of els) {
      let cc = cardAnchors.find((x) => x.el === el);
      const rect = el.getBoundingClientRect();
      if (!cc) {
        // rounded-corner paper: a slightly rounded rectangle shape
        const shape = new THREE.Shape();
        const r = 12, w = 100, h = 100;
        shape.moveTo(-w / 2 + r, -h / 2);
        shape.lineTo(w / 2 - r, -h / 2);
        shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
        shape.lineTo(w / 2, h / 2 - r);
        shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
        shape.lineTo(-w / 2 + r, h / 2);
        shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
        shape.lineTo(-w / 2, -h / 2 + r);
        shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 6), CARD_MAT);
        mesh.castShadow = true;
        mesh.rotation.z = (parseFloat(el.dataset.rot || "0") || 0) * (Math.PI / 180);
        deskGroupB.add(mesh);
        cc = { el, mesh };
        cardAnchors.push(cc);
      }
      cc.mesh.scale.set(rect.width + 20, rect.height + 20, 1);
      cc.mesh.position.set(
        rect.left + rect.width / 2 - window.innerWidth / 2,
        window.innerHeight / 2 - (rect.top + window.scrollY) - rect.height / 2 + 6,
        -30,
      );
    }
    for (let i = cardAnchors.length - 1; i >= 0; i--) {
      if (!els.includes(cardAnchors[i].el)) {
        deskGroupB.remove(cardAnchors[i].mesh);
        cardAnchors[i].mesh.geometry.dispose();
        cardAnchors.splice(i, 1);
      }
    }
  };
  const resizeB = () => {
    rendererB.setSize(window.innerWidth, window.innerHeight);
    cameraB.left = -window.innerWidth / 2;
    cameraB.right = window.innerWidth / 2;
    cameraB.top = window.innerHeight / 2;
    cameraB.bottom = -window.innerHeight / 2;
    cameraB.updateProjectionMatrix();
  };
  resizeB();
  window.addEventListener("resize", resizeB);
  const onTxtB = () => {
    const on = document.documentElement.classList.contains("txt-mode");
    backCv.style.display = on ? "none" : "block";
  };
  window.addEventListener("sketch-txt", onTxtB);
  onTxtB();

  const ROPE_MAT = new THREE.MeshStandardMaterial({ color: COL_ROPE.clone(), roughness: 0.88 });
  const NAIL_MAT = new THREE.MeshStandardMaterial({ color: COL_NAIL.clone(), metalness: 0.7, roughness: 0.5 });
  const NAIL_HEAD_MAT = new THREE.MeshStandardMaterial({ color: COL_NAIL.clone().multiplyScalar(1.35), metalness: 0.6, roughness: 0.45 });

  // clip material shared by every 3D paperclip

  // drift dust (foreground motes)
  const dustN = 90;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4000;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 3000;
    dustPos[i * 3 + 2] = -30 + Math.random() * 20;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const DUST_MAT = new THREE.PointsMaterial({ color: 0x8d8672, size: 4, transparent: true, opacity: 0.35, sizeAttenuation: false });
  const dust = new THREE.Points(dustGeo, DUST_MAT);
  scene.add(dust);

  // TEXT MODE tint: rope/nails/clips/dust go phosphor
  const applyTxt = (on: boolean) => {
    ROPE_MAT.color.copy(on ? COL_ROPE_TXT : COL_ROPE);
    NAIL_MAT.color.copy(on ? new THREE.Color("#38cd7e") : COL_NAIL);
    NAIL_HEAD_MAT.color.copy(on ? new THREE.Color("#a4ffc4") : COL_NAIL.clone().multiplyScalar(1.35));
    CLIP_MAT.color.copy(on ? COL_CLIP_TXT : COL_CLIP);
    DUST_MAT.color.set(on ? 0x5cf09e : 0x8d8672);
  };
  stageTint = applyTxt;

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
  // CRT toggle broadcast (the App no longer imports this module directly —
  // the stage chunk loads on idle and listens instead)
  const onTxt = (e: Event) => applyTxt(Boolean((e as CustomEvent<boolean>).detail));
  window.addEventListener("sketch-txt", onTxt);
  applyTxt(document.documentElement.classList.contains("txt-mode"));

  /* -- the ONE rope, REAL gravity: a verlet particle chain pinned at the
     Z-turn nails. No baked sag -- gravity + distance constraints do it. -- */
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
  const TUBE_SEG = 240;
  const TUBE_RAD = 6;
  const SEG_R = 2.0;
  const GRAV = 1500;
  const DAMP = 0.986;
  const ITER = 5;

  let layoutKey = "";
  const buildRope = () => {
    const rows = [...document.querySelectorAll<HTMLElement>(".band .band-row")];
    if (rows.length === 0) return;
    const vw = window.innerWidth;
    const rects = rows.map((el) => el.getBoundingClientRect());
    const docTop = (r: DOMRect) => r.top + window.scrollY;
    // rebuild gate: only a real layout change re-initializes the physics —
    // a periodic rebuild would snap the settled rope every 1.2s
    const key = vw + "x" + window.innerHeight + "|" + rows.map((el) => {
      const r = el.getBoundingClientRect();
      return Math.round(r.left) + "," + Math.round(r.top + window.scrollY) + "," + Math.round(r.width);
    }).join("|");
    if (key === layoutKey) return;
    layoutKey = key;
    const margin = Math.min(90, vw * 0.06);
    const pageH = (document.querySelector<HTMLElement>("#root")?.offsetHeight ?? 1e9) - 30;

    // ideal serpentine route -- the nails pin it; gravity does the sag
    const path: [number, number][] = [];
    const first = rects[0];
    const xStart = Math.max(margin, first.left + 60);
    path.push([xStart, docTop(first) - 40]);
    let side: "L" | "R" = "L";
    const nailPts: [number, number][] = [];
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const y = docTop(r) - 16; // the gap above the note tops
      if (y > pageH) break;
      const xL = r.left + 24;
      const xR = r.right - 24;
      const nailX = side === "L" ? xL : xR;
      path.push([nailX, y]);
      nailPts.push([nailX, y]);
      const oppX = side === "L" ? xR : xL;
      nailPts.push([oppX, y]); // BOTH run ends pinned — nails spread wide
      for (let s = 1; s <= 14; s++) {
        const t = s / 14;
        path.push([nailX + (oppX - nailX) * t, y]);
      }
      if (i < rects.length - 1) {
        const nextY = docTop(rects[i + 1]) - 16;
        const edgeX = side === "L" ? xR + 12 : xL - 12; // outside the notes
        for (let s = 1; s <= 10; s++) {
          const t = s / 10;
          path.push([edgeX, y + (nextY - y) * t]);
        }
      }
      side = side === "L" ? "R" : "L";
    }

    // resample the polyline into an even particle chain
    const segLens: number[] = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      segLens.push(d); total += d;
    }
    const n = Math.max(60, Math.min(320, Math.round(total / 55)));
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
    const pins = new Set<number>();
    const nailMeta: { idx: number; x: number; y: number }[] = [];
    for (const [nx, ny] of nailPts) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < n; i++) {
        const d = (px[i] - nx) * (px[i] - nx) + (py[i] - ny) * (py[i] - ny);
        if (d < bd) { bd = d; bi = i; }
      }
      pins.add(bi);
      nailMeta.push({ idx: bi, x: px[bi], y: py[bi] });
    }
    const rest = new Float32Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      rest[i] = Math.hypot(px[i + 1] - px[i], py[i + 1] - py[i]) * 1.045;
    }
    phys = { px, py, ox: px.slice(), oy: py.slice(), rest, pins, n };

    // tube topology once -- the position attribute is rewritten per frame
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
      const nail = makeNailMesh(document.documentElement.classList.contains("txt-mode"));
      nail.position.set(nm.x - vw / 2, window.innerHeight / 2 - nm.y, -4);
      ropeGroup.add(nail);
    }
    deskGroup.add(ropeGroup);
  };

  /** verlet step + distance constraints + rewrite the tube vertices */
  const stepRope = (dt: number) => {
    if (!phys || !ropeMesh) return;
    const { px, py, ox, oy, rest, pins, n } = phys;
    const dt2 = Math.min(dt, 1 / 30) * Math.min(dt, 1 / 30);
    for (let i = 0; i < n; i++) {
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
        const w0 = pins.has(i) ? 0 : 1;
        const w1 = pins.has(i + 1) ? 0 : 1;
        const sw = w0 + w1;
        if (sw === 0) continue;
        px[i] += dx * diff * (w0 / sw);
        py[i] += dy * diff * (w0 / sw);
        px[i + 1] -= dx * diff * (w1 / sw);
        py[i + 1] -= dy * diff * (w1 / sw);
      }
    }
    // rewrite the tube vertices along the (possibly sagging) chain
    const geo = ropeMesh.geometry as THREE.BufferGeometry;
    const attr = geo.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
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
    let nX = 0, nY = 1;
    for (let i = 0; i <= TUBE_SEG; i++) {
      const dot = nX * tangX[i] + nY * tangY[i];
      nX -= dot * tangX[i]; nY -= dot * tangY[i];
      const len = Math.hypot(nX, nY) || 1;
      nX /= len; nY /= len;
      const [cx, cy] = ringPt(i);
      const wx = cx - vw / 2;
      const wy = window.innerHeight / 2 - cy;
      const bX = -tangY[i], bY = tangX[i]; // binormal in-plane
      for (let j = 0; j < TUBE_RAD; j++) {
        const th = (j / TUBE_RAD) * Math.PI * 2;
        const co = Math.cos(th), si = Math.sin(th);
        const o = (i * TUBE_RAD + j) * 3;
        arr[o] = wx + (nX * co + bX * si) * SEG_R;
        arr[o + 1] = wy + (nY * co + bY * si) * SEG_R;
        arr[o + 2] = si * SEG_R * 0.9;
      }
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };

  /** the rope's doc-space y at a given x (nearest particle, height-weighted) —
      the paperclips hook onto the real sagged rope, not a guessed line */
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

  /* ── 3D paperclips: one per note / cover card ── */
  type ClipA = { el: HTMLElement; mesh: THREE.Mesh; cx: number; nearDocY: number };
  const clipAnchors: ClipA[] = [];
  const clipEls = () => [...document.querySelectorAll<HTMLElement>(".note, .cover-note")];
  const syncClips = () => {
    const els = clipEls();
    for (const el of els) {
      let c = clipAnchors.find((x) => x.el === el);
      const rect = el.getBoundingClientRect();
      if (!c) {
        const mesh = makeClipMesh(1, CLIP_MAT);
        mesh.rotation.z = (parseFloat(el.dataset.rot || "0") || 0) * (Math.PI / 180);
        mesh.position.z = 6;
        scene.add(mesh);
        c = { el, mesh, cx: 0, nearDocY: 0 };
        clipAnchors.push(c);
      }
      // cache the anchor point; the y tracks the sagging rope per frame
      c.cx = rect.left + rect.width / 2;
      c.nearDocY = rect.top + window.scrollY - 40;
      c.mesh.position.x = c.cx - window.innerWidth / 2;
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
    syncCards();
    applyTxt(document.documentElement.classList.contains("txt-mode"));
    // the whole desk slides with scroll = camera travels top→bottom
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
    deskGroupB.position.y = window.scrollY;
  };

  let raf = 0;
  let lastSync = 0;
  let lastT = 0;
  let lastRender = 0;
  let scrollDirty = true;
  const onScrollSync = () => {
    scrollDirty = true;
    if (ropeGroup) ropeGroup.position.y = window.scrollY; // cheap: rope tracks scroll every frame
  };
  window.addEventListener("scroll", onScrollSync, { passive: true });

  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (scrollDirty || t - lastSync > 1200) {
      scrollDirty = false;
      lastSync = t;
      // never let a sync error kill the render loop — the last good frame
      // would freeze on screen (stale ropes floating in blank space)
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
    stepRope(dt);
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
    for (let i = 0; i < clipAnchors.length; i++) {
      const c = clipAnchors[i];
      c.mesh.rotation.z += Math.sin(t / 1500 + i) * 0.0006;
      // ride the sagging rope: sample the physics at this note's x
      const ropeY = ropeYAt(c.cx, c.nearDocY);
      if (ropeY != null) {
        c.mesh.position.y = window.innerHeight / 2 - (ropeY - window.scrollY) - 4;
      }
    }
    dust.rotation.z = t / 90000;
    // settled skip: once the physics calms and nothing scrolled, stop
    // repainting both scenes (battery + sustained fps on phones)
    let maxMove = 0;
    if (phys) {
      for (let i = 0; i < phys.n; i++) {
        const mx = Math.abs(phys.px[i] - phys.ox[i]);
        const my = Math.abs(phys.py[i] - phys.oy[i]);
        if (mx > maxMove) maxMove = mx;
        if (my > maxMove) maxMove = my;
      }
    }
    if (maxMove > 0.25 || scrollDirty || t - lastRender > 600) {
      renderer.render(scene, camera);
      rendererB.render(sceneB, cameraB);
      lastRender = t;
    }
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
  // cover/image loads shift the layout after first paint — force rebuilds
  // so the rope never lingers on a stale geometry
  window.addEventListener("load", () => { scrollDirty = true; });
  for (const ms of [1500, 4000, 8000]) {
    setTimeout(() => { scrollDirty = true; }, ms);
  }

  return () => {
    window.removeEventListener("resize", resize);
    window.removeEventListener("sketch-txt", onTxt);
    window.removeEventListener("scroll", onScrollSync);
    document.removeEventListener("visibilitychange", onVis);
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
