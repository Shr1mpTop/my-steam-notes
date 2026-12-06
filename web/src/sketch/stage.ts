import * as THREE from "three";

/* ────────────────────────────────────────────────────────────
 * The three.js desk: white grid-paper plane, a catenary linen
 * rope (tube) synced to each band's DOM anchor, soft shadows,
 * drifting pencil dust, pointer parallax. Orthographic camera so
 * 3D ropes align pixel-perfect with the DOM notes below them.
 * ──────────────────────────────────────────────────────────── */

export type AnchorRect = { x: number; y: number; w: number };

function paperTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f9f8f2";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "rgba(40, 38, 30, 0.15)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const p = i * 64;
    ctx.beginPath();
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, 512);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(512, p + 0.5);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(204, 69, 56, 0.35)";
  ctx.beginPath();
  ctx.moveTo(90.5, 0);
  ctx.lineTo(90.5, 512);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* ────────────────────────────────────────────────────────────
 * attachStage(canvas, anchors) — orthographic paper desk:
 * grid-paper plane, per-band linen ropes with shadows, drifting
 * pencil dust, pointer parallax, scroll-linked paper drift.
 * ──────────────────────────────────────────────────────────── */
let stageTint: ((on: boolean) => void) | null = null;

/** flip the whole three.js desk between paper and phosphor (TEXT MODE) */
export function setStageTxtMode(on: boolean): void {
  stageTint?.(on);
}

export function attachStage(canvas: HTMLCanvasElement, anchors: () => HTMLElement[]): () => void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => undefined;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  // paper: big grid plane far behind (receives shadows)
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: paperTexture() }),
  );  paper.position.z = -60;
  paper.scale.set(100, 100, 1);
  scene.add(paper);

  // lights: soft ambient + warm key with shadows
  scene.add(new THREE.AmbientLight(0xfff8ec, 1.15));
  const key = new THREE.DirectionalLight(0xfff2d8, 1.1);
  key.position.set(-4, 6, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  scene.add(key);

  // linen ropes: one tube per band anchor, rebuilt when its rect changes
  // (rope handles live further down, next to syncRopes)
  const ROPE_MAT = new THREE.MeshStandardMaterial({ color: "#8d7d54", roughness: 0.85 });
  // gravity catenary: a real hanging rope sags in a parabola — steep at the
  // attachment points, flat at the bottom. sag scales with span.
  const ropeGeoFor = (w: number): THREE.TubeGeometry => {
    const sag = Math.max(8, Math.min(30, w * 0.045));
    const pts: THREE.Vector3[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(new THREE.Vector3(w * t, sag * 4 * t * (1 - t), 0));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.9, 6);
  };

  // pencil dust
  const dustN = 160;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4000;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 3000;
    dustPos[i * 3 + 2] = -40 + Math.random() * 30;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const DUST_MAT = new THREE.PointsMaterial({ color: "#8d8672", size: 5, transparent: true, opacity: 0.4, sizeAttenuation: false });
  const dust = new THREE.Points(dustGeo, DUST_MAT);
  scene.add(dust);

  // TEXT MODE: tint the whole desk phosphor-green instead of hiding it
  const applyTxt = (on: boolean) => {
    (paper.material as THREE.MeshBasicMaterial).color.set(on ? 0x24413a : 0xffffff);
    ROPE_MAT.color.set(on ? 0x2f7d52 : 0x8d7d54);
    DUST_MAT.color.set(on ? 0x49e88a : 0x8d8672);
    DUST_MAT.opacity = on ? 0.55 : 0.4;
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
    paper.scale.set((w + 400) / 512, (h + 400) / 512, 1);
    paper.position.set(0, 0, -60);
  };
  resize();
  window.addEventListener("resize", resize);
  // paper drifts with the page scroll — wrapped at one texture period so the
  // grid repeats seamlessly no matter how deep the page scrolls
  const onScroll = () => {
    const period = (window.innerHeight + 400) / 512;
    paper.position.y = (window.scrollY * 0.4) % period;
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  // rebuild rope tubes when a band's width changes (fonts/layout settle)
  type Rope = { el: HTMLElement; mesh: THREE.Mesh; lastW: number; lastTop: number; baseX: number; baseY: number };
  const ropes: Rope[] = [];
  const syncRopes = () => {
    const els = anchors();
    for (const el of els) {
      let rope = ropes.find((r) => r.el === el);
      const rect = el.getBoundingClientRect();
      if (!rope) {
        const mesh = new THREE.Mesh(ropeGeoFor(rect.width), ROPE_MAT);
        mesh.castShadow = true;
        scene.add(mesh);
        rope = { el, mesh, lastW: rect.width, lastTop: rect.top, baseX: 0, baseY: 0 };
        ropes.push(rope);
      }
      if (Math.abs(rope.lastW - rect.width) > 2) {
        rope.mesh.geometry.dispose();
        rope.mesh.geometry = ropeGeoFor(rect.width);
        rope.lastW = rect.width;
      }
      rope.baseX = rect.left + rect.width / 2 - window.innerWidth / 2;
      // 10px above the row top: the rope peeks over the note tops so the
      // paperclips visibly reach it
      rope.baseY = window.innerHeight / 2 - rect.top + 10;
      rope.mesh.position.set(rope.baseX, rope.baseY, -4);
    }
    for (let i = ropes.length - 1; i >= 0; i--) {
      if (!els.includes(ropes[i].el)) {
        scene.remove(ropes[i].mesh);
        ropes[i].mesh.geometry.dispose();
        ropes.splice(i, 1);
      }
    }
  };

  let raf = 0;
  let lastSync = 0;
  let scrollDirty = true;
  const onScrollSync = () => { scrollDirty = true; };
  window.addEventListener("scroll", onScrollSync, { passive: true });
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    // ropes must track layout and scroll immediately — a stale rope reads
    // as "floating wire embedded in the page"
    if (scrollDirty || t - lastSync > 900) {
      scrollDirty = false;
      lastSync = t;
      syncRopes();
    }
    // gentle rope sway AROUND the synced base position (never overwrite it)
    for (let i = 0; i < ropes.length; i++) {
      const r = ropes[i];
      r.mesh.position.x = r.baseX + Math.sin(t / 2100 + i * 1.3) * 6;
      r.mesh.rotation.z = Math.sin(t / 1700 + i * 0.9) * 0.01;
      r.mesh.position.y = r.baseY + Math.cos(t / 2600 + i) * 3;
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
      raf = requestAnimationFrame(tick);
    }
  };
  document.addEventListener("visibilitychange", onVis);
  raf = requestAnimationFrame(tick);

  return () => {
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVis);
    cancelAnimationFrame(raf);
    for (const r of ropes) {
      scene.remove(r.mesh);
      r.mesh.geometry.dispose();
    }
    dustGeo.dispose();
    paper.geometry.dispose();
    (paper.material as THREE.Material).dispose();
    ROPE_MAT.dispose();
    renderer.dispose();
  };
}
