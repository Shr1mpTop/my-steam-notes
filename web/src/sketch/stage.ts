import * as THREE from "three";

/* ────────────────────────────────────────────────────────────
 * FOREGROUND stage — renders IN FRONT of the note cards:
 *   • catenary ropes spanning each band-row (cast shadows)
 *   • 3D paperclip meshes hooked over the rope, legs piercing
 *     down across the note tops
 *   • a ShadowMaterial catcher that paints rope/clip shadows
 *     onto the page behind (the "projected shadow" layer)
 * The desk grid itself lives in CSS; this canvas is transparent
 * except for the foreground furniture. World units = CSS px
 * (orthographic camera mapped to the viewport), so everything
 * tracks DOM layout 1:1 and the camera effectively slides from
 * the top band to the bottom as the page scrolls.
 * ──────────────────────────────────────────────────────────── */

let stageTint: ((on: boolean) => void) | null = null;

/** flip the furniture between paper-ink and phosphor (TEXT MODE) */
export function setStageTxtMode(on: boolean): void {
  stageTint?.(on);
}

const COL_ROPE = new THREE.Color("#8d7d54");
const COL_ROPE_TXT = new THREE.Color("#3fff7f");
const COL_CLIP = new THREE.Color("#8f949c");
const COL_CLIP_TXT = new THREE.Color("#7dff9e");

/** paperclip wire path in local space; origin hangs on the rope,
 *  legs run down across the note top ("piercing" the paper) */
function clipWirePoints(scale: number): THREE.Vector3[] {
  const p: [number, number][] = [
    [0, 0],        // rope contact
    [9, -2],       // out and over the rope
    [9, 14],       // outer leg down
    [-7, 14],      // across the bottom of the outer loop
    [-7, -4],      // inner leg up (through the paper)
    [-2, -4],      // inner hook top
    [-2, 8],       // inner leg down
  ];
  return p.map(([x, y]) => new THREE.Vector3(x * scale, y * scale, 0));
}

function makeClipMesh(scale: number): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(clipWirePoints(scale), false, "catmullrom", 0.4);
  const geo = new THREE.TubeGeometry(curve, 48, 1.7 * scale, 8, false);
  const mat = new THREE.MeshStandardMaterial({ color: COL_CLIP.clone(), metalness: 0.85, roughness: 0.35 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function attachStage(canvas: HTMLCanvasElement): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 400);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  // shadow catcher: transparent plane that only renders the projected
  // shadows — sits behind the furniture, in front of the DOM
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  catcher.position.z = -120;
  catcher.scale.set(100, 100, 1);
  catcher.receiveShadow = true;
  scene.add(catcher);

  // lights: soft ambient + key with shadows (shadow camera tracks viewport)
  scene.add(new THREE.AmbientLight(0xfff8ec, 1.2));
  const key = new THREE.DirectionalLight(0xfff2d8, 1.15);
  key.position.set(-260, 320, 380);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  key.shadow.camera.left = -1400;
  key.shadow.camera.right = 1400;
  key.shadow.camera.top = 1400;
  key.shadow.camera.bottom = -1400;
  scene.add(key);

  const ROPE_MAT = new THREE.MeshStandardMaterial({ color: COL_ROPE.clone(), roughness: 0.85 });
  const ropeGeoFor = (w: number): THREE.TubeGeometry => {
    const sag = Math.max(8, Math.min(30, w * 0.045));
    const pts: THREE.Vector3[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(new THREE.Vector3(w * t, -sag * 4 * t * (1 - t), 0));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 1.1, 6);
  };

  // 3D paperclips: one per note / cover card
  type Clip = { el: HTMLElement; mesh: THREE.Mesh; baseX: number; baseY: number; rot: number };
  const clips: Clip[] = [];
  const clipEls = () => [...document.querySelectorAll<HTMLElement>(".note, .cover-note")];

  // drift dust (foreground motes, no shadows)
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

  // TEXT MODE tint: ropes/clips go phosphor
  const applyTxt = (on: boolean) => {
    ROPE_MAT.color.copy(on ? COL_ROPE_TXT : COL_ROPE);
    for (const c of clips) {
      const m = c.mesh.material as THREE.MeshStandardMaterial;
      m.color.copy(on ? COL_CLIP_TXT : COL_CLIP);
    }
    DUST_MAT.color.set(on ? 0x49e88a : 0x8d8672);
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

  // rope + clip sync from the live DOM layout
  type Anchor = { el: HTMLElement; mesh: THREE.Mesh; lastW: number; baseX: number; baseY: number };
  const anchors: Anchor[] = [];
  const syncAnchors = () => {
    const els = [...document.querySelectorAll<HTMLElement>(".band .band-row")];
    for (const el of els) {
      let a = anchors.find((r) => r.el === el);
      const rect = el.getBoundingClientRect();
      if (!a) {
        const mesh = new THREE.Mesh(ropeGeoFor(rect.width), ROPE_MAT);
        mesh.castShadow = true;
        scene.add(mesh);
        a = { el, mesh, lastW: rect.width, baseX: 0, baseY: 0 };
        anchors.push(a);
      }
      if (Math.abs(a.lastW - rect.width) > 2) {
        a.mesh.geometry.dispose();
        a.mesh.geometry = ropeGeoFor(rect.width);
        a.lastW = rect.width;
      }
      // 10px above the row top so the rope peeks over the note tops
      a.baseX = rect.left + rect.width / 2 - window.innerWidth / 2;
      a.baseY = window.innerHeight / 2 - rect.top + 10;
      a.mesh.position.set(a.baseX, a.baseY, -6);
    }
    for (let i = anchors.length - 1; i >= 0; i--) {
      if (!els.includes(anchors[i].el)) {
        scene.remove(anchors[i].mesh);
        anchors[i].mesh.geometry.dispose();
        anchors.splice(i, 1);
      }
    }
  };

  type ClipAnchor = { el: HTMLElement; mesh: THREE.Mesh; baseX: number; baseY: number };
  const clipAnchors: ClipAnchor[] = [];
  const syncClips = () => {
    const els = clipEls();
    for (const el of els) {
      let c = clipAnchors.find((x) => x.el === el);
      const rect = el.getBoundingClientRect();
      if (!c) {
        const rot = (parseFloat(el.dataset.rot || "0") || 0) * (Math.PI / 180);
        const mesh = makeClipMesh(1);
        mesh.rotation.z = rot;
        scene.add(mesh);
        c = { el, mesh, baseX: 0, baseY: 0 };
        clipAnchors.push(c);
      }
      // top-centre of the note: the clip hangs on the rope and its legs
      // run down across the paper
      c.baseX = rect.left + rect.width / 2 - window.innerWidth / 2;
      c.baseY = window.innerHeight / 2 - rect.top + 2;
      c.mesh.position.set(c.baseX, c.baseY, 2);
    }
    for (let i = clipAnchors.length - 1; i >= 0; i--) {
      if (!els.includes(clipAnchors[i].el)) {
        scene.remove(clipAnchors[i].mesh);
        clipAnchors[i].mesh.geometry.dispose();
        (clipAnchors[i].mesh.material as THREE.Material).dispose();
        clipAnchors.splice(i, 1);
      }
    }
  };

  const syncAll = () => {
    syncAnchors();
    syncClips();
    applyTxt(!!document.documentElement.querySelector("txt-mode, .txt-mode") &&
      document.documentElement.classList.contains("txt-mode"));
  };

  let raf = 0;
  let lastSync = 0;
  let scrollDirty = true;
  const onScrollSync = () => { scrollDirty = true; };
  window.addEventListener("scroll", onScrollSync, { passive: true });
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (scrollDirty || t - lastSync > 900) {
      scrollDirty = false;
      lastSync = t;
      syncAll();
    }
    // pendulum rock around the synced bases (never overwrite them)
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      a.mesh.position.x = a.baseX + Math.sin(t / 2100 + i * 1.3) * 5;
      a.mesh.position.y = a.baseY + Math.cos(t / 2600 + i) * 2.5;
    }
    for (let i = 0; i < clipAnchors.length; i++) {
      const c = clipAnchors[i];
      c.mesh.position.x = c.baseX + Math.sin(t / 1800 + i * 1.1) * 2;
      c.mesh.rotation.z = (parseFloat(c.el.dataset.rot || "0") * (Math.PI / 180)) + Math.sin(t / 1500 + i) * 0.03;
    }
    dust.rotation.z = t / 90000;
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

  return () => {
    window.removeEventListener("resize", resize);
    window.removeEventListener("scroll", onScrollSync);
    document.removeEventListener("visibilitychange", onVis);
    cancelAnimationFrame(raf);
    for (const a of anchors) {
      scene.remove(a.mesh);
      a.mesh.geometry.dispose();
    }
    for (const c of clipAnchors) {
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      (c.mesh.material as THREE.Material).dispose();
    }
    dustGeo.dispose();
    catcher.geometry.dispose();
    ROPE_MAT.dispose();
    DUST_MAT.dispose();
  };
}
