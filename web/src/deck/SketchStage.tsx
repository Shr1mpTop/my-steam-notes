import { useEffect } from "react";
import * as THREE from "three";

/* ────────────────────────────────────────────────────────────
 * SketchStage — the 3D desk the whole sketch deck sits on.
 * A white grid-paper plane, a linen rope (tube on a catenary),
 * scattered paper scraps that CAST REAL SHADOWS, a warm spot
 * light, and pointer parallax. Renders continuously but cheaply
 * (dpr 1, ~200 tris); pauses when the tab hides; skipped under
 * prefers-reduced-motion. Sits behind everything (z-index -1);
 * the body goes transparent while it is active.
 * ──────────────────────────────────────────────────────────── */

function gridTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f9f8f2";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "rgba(40, 38, 30, 0.16)";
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
  // faint margin rule, like a real notebook page
  ctx.strokeStyle = "rgba(204, 69, 56, 0.4)";
  ctx.beginPath();
  ctx.moveTo(96.5, 0);
  ctx.lineTo(96.5, 512);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = 4;
  return tex;
}

export function SketchStage(): null {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = document.createElement("canvas");
    canvas.className = "sketch-stage";
    document.body.appendChild(canvas);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    } catch {
      canvas.remove();
      return;
    }
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f9f8f2");

    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
    camera.position.set(0, -1.5, 10.5);
    camera.lookAt(0, 1.2, 0);

    // the paper: grid plane catching shadows
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 30),
      new THREE.MeshStandardMaterial({ map: gridTexture(), roughness: 0.95 }),
    );
    paper.position.set(0, -1.2, -3);
    paper.receiveShadow = true;
    scene.add(paper);

    // lights: warm spot + soft ambient (the "desk lamp")
    scene.add(new THREE.AmbientLight(0xfff8ec, 1.1));
    const spot = new THREE.DirectionalLight(0xfff2d8, 1.6);
    spot.position.set(5, 9, 7);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.camera.left = -16;
    spot.shadow.camera.right = 16;
    spot.shadow.camera.top = 12;
    spot.shadow.camera.bottom = -8;
    scene.add(spot);

    // the linen rope: catenary tube across the top of the scene
    const ropePts = [
      new THREE.Vector3(-16, 5.4, -1.5),
      new THREE.Vector3(-8, 4.4, -1.5),
      new THREE.Vector3(0, 4.2, -1.5),
      new THREE.Vector3(8, 4.4, -1.5),
      new THREE.Vector3(16, 5.4, -1.5),
    ];
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts), 72, 0.075, 8),
      new THREE.MeshStandardMaterial({ color: "#b5a47a", roughness: 0.85 }),
    );
    rope.castShadow = true;
    scene.add(rope);

    // a few pinned paper scraps casting shadows
    const scrapMat = new THREE.MeshStandardMaterial({ color: "#fdfbf2", roughness: 0.9, side: THREE.DoubleSide });
    const scraps: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const scrap = new THREE.Mesh(new THREE.PlaneGeometry(1.7 + Math.random() * 0.5, 2.1), scrapMat.clone());
      scrap.position.set(-11 + i * 4.6 + (Math.random() - 0.5), 3.1 + Math.random() * 0.5, -1.2);
      scrap.rotation.z = (Math.random() - 0.5) * 0.16;
      scrap.castShadow = true;
      scrap.receiveShadow = true;
      scene.add(scrap);
      scraps.push(scrap);
    }

    // pencil dust: light specks drifting between the light and the desk
    const dustGeo = new THREE.BufferGeometry();
    const N = 140;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 10 - 1;
      pos[i * 3 + 2] = -1 + Math.random() * 6;
    }
    dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: "#8d8672", size: 0.045, transparent: true, opacity: 0.55 }));
    scene.add(dust);

    // pointer parallax + slow sway
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 1.6;
      ty = (e.clientY / window.innerHeight - 0.5) * 0.9;
    };
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      cx += (tx - cx) * 0.03;
      cy += (ty - cy) * 0.03;
      camera.position.x = cx;
      camera.position.y = -1.5 + cy * 0.6 + Math.sin(t / 2600) * 0.12;
      camera.lookAt(0, 1.2, 0);
      rope.position.x = Math.sin(t / 1900) * 0.24; // the rope sways
      rope.position.y = Math.cos(t / 2400) * 0.1;
      scraps.forEach((s, i) => {
        s.rotation.z = (i % 2 ? -1 : 1) * (0.05 + Math.sin(t / 2100 + i * 1.7) * 0.03);
      });
      dust.rotation.y = t / 26000;
      renderer.render(scene, camera);
    };
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(tick);

    document.documentElement.classList.add("has-stage");
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove("has-stage");
      renderer.dispose();
      dustGeo.dispose();
      paper.geometry.dispose();
      (paper.material as THREE.Material).dispose();
      rope.geometry.dispose();
      (rope.material as THREE.Material).dispose();
      scraps.forEach((s) => {
        s.geometry.dispose();
        (s.material as THREE.Material).dispose();
      });
      canvas.remove();
    };
  }, []);
  return null;
}
