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
  key.shadow.mapSize.set(2048, 2048);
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

  /* ── rope path build: ONE Z-shaped rope down the whole desk ── */
  type Nail = { mesh: THREE.Group; x: number; y: number };
  let ropeGroup: THREE.Group | null = null;

  const buildRope = () => {
    const rows = [...document.querySelectorAll<HTMLElement>(".band .band-row")];
    if (rows.length === 0) return;
    const vw = window.innerWidth;
    const rects = rows.map((el) => el.getBoundingClientRect());
    const docTop = (r: DOMRect) => r.top + window.scrollY;

    // X turns alternate: row edges ± a margin so the rope reads as pinned
    const margin = Math.min(90, vw * 0.06);
    const pts: THREE.Vector3[] = [];
    const nails: Nail[] = [];

    // anchor tail: from the very top of the page down to the first row
    const first = rects[0];
    const xStart = Math.max(margin, first.left + 60);
    const yStart = docTop(first) - 40;
    pts.push(new THREE.Vector3(xStart - vw / 2, -(yStart), 0));

    let side: "L" | "R" = "L";
    // true content height (scrollHeight includes the viewport minimum on
    // oversized windows — it would let the rope wander into blank space)
    const pageH = (document.querySelector<HTMLElement>("#root")?.offsetHeight ?? 1e9) - 30;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const y = docTop(r) - 16; // rope rides the GAP above the notes —
      // never crossing their content (the clips bridge rope→paper)
      if (y > pageH) break;    // row beyond the content — stop the walk
      const xL = r.left + 24;
      const xR = r.right - 24;
      const nailX = side === "L" ? xL : xR;
      // turn point at this row's edge
      pts.push(new THREE.Vector3(nailX - vw / 2, -y, 0));
      nails.push({ mesh: null as unknown as THREE.Group, x: nailX, y });
      // horizontal run to the opposite edge (slight sag baked in)
      const oppX = side === "L" ? xR : xL;
      const steps = 14;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const x = nailX + (oppX - nailX) * t;
        const sag = Math.sin(Math.PI * t) * Math.min(10, (oppX - nailX) * 0.02);
        const yClamped = Math.min(y + sag, pageH);
        pts.push(new THREE.Vector3(x - vw / 2, -(yClamped), 0));
      }
      // inter-row descent: drop VERTICALLY in the margin just OUTSIDE the
      // note edge — never a diagonal across the next band's paper
      if (i < rects.length - 1) {
        const next = rects[i + 1];
        const nextY = Math.min(docTop(next) - 16, pageH);
        const edgeX = (side === "L" ? xR + 12 : xL - 12); // outside the notes
        const vsteps = 10;
        for (let s = 1; s <= vsteps; s++) {
          const t = s / vsteps;
          pts.push(new THREE.Vector3(edgeX - vw / 2, -(y + (nextY - y) * t), 0));
        }
        // the rope arrives at the same side — the next turn keeps it
      }
      side = side === "L" ? "R" : "L";
    }

    // build one tube through the whole path
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.2);
    const geo = new THREE.TubeGeometry(curve, Math.min(900, pts.length * 3), 1.4, 6, false);

    if (ropeGroup) {
      deskGroup.remove(ropeGroup);
      ropeGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    ropeGroup = new THREE.Group();
    const ropeMesh = new THREE.Mesh(geo, ROPE_MAT);
    ropeMesh.castShadow = true;
    ropeGroup.add(ropeMesh);
    // nails at the turn points
    for (const n of nails) {
      const nail = makeNailMesh(document.documentElement.classList.contains("txt-mode"));
      nail.position.set(n.x - vw / 2, -n.y, -4);
      ropeGroup.add(nail);
    }
    deskGroup.add(ropeGroup);
  };

  /* ── 3D paperclips: one per note / cover card ── */
  type ClipA = { el: HTMLElement; mesh: THREE.Mesh };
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
        c = { el, mesh };
        clipAnchors.push(c);
      }
      c.mesh.position.set(
        rect.left + rect.width / 2 - window.innerWidth / 2,
        // the clip's hook wraps the rope (16px above the note top) and its
        // legs run down across the paper — the rope→card bridge
        window.innerHeight / 2 - rect.top - 12,
        6,
      );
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
    applyTxt(document.documentElement.classList.contains("txt-mode"));
    // the whole desk slides with scroll = camera travels top→bottom
    if (ropeGroup) ropeGroup.position.y = window.scrollY;
  };

  let raf = 0;
  let lastSync = 0;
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
    // pendulum rock of the whole rope + clip shimmer (positions only)
    if (ropeGroup) ropeGroup.rotation.z = Math.sin(t / 2400) * 0.004;
    for (let i = 0; i < clipAnchors.length; i++) {
      const c = clipAnchors[i];
      c.mesh.rotation.z += Math.sin(t / 1500 + i) * 0.0006;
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
