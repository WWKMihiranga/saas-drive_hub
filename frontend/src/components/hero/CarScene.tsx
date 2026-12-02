"use client";
import { useEffect, useRef } from "react";

/**
 * Low-poly learner car on a turntable, built from simple shapes (no model
 * download). three.js is imported on demand, renders at ≤1.5× pixel density,
 * and stops rendering when off screen or when the tab is hidden.
 * Drag to spin it.
 */
export default function CarScene({ onReady, className }: { onReady?: () => void; className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      if (disposed || !host.current) return;
      const el = host.current;
      const reduce = document.documentElement.classList.contains("reduce-motion");

      const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, alpha: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.touchAction = "pan-y";
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
      camera.position.set(8.8, 5.6, 8.8);
      camera.lookAt(0, 0.55, 0);

      scene.add(new THREE.HemisphereLight(0xffffff, 0xc9ccd6, 1.6));
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(4, 8, 5);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xffd27a, 1.2);
      rim.position.set(-6, 3, -4);
      scene.add(rim);

      const car = new THREE.Group();
      scene.add(car);
      const geos: { dispose: () => void }[] = [];
      const mats: { dispose: () => void }[] = [];
      const track = <T extends { dispose: () => void }>(x: T, list: { dispose: () => void }[]) => (list.push(x), x);

      const paint = track(new THREE.MeshStandardMaterial({ color: 0xf7f8fb, roughness: 0.32, metalness: 0.15 }), mats);
      const glass = track(new THREE.MeshStandardMaterial({ color: 0x1a1f30, roughness: 0.12, metalness: 0.6 }), mats);
      const rubber = track(new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: 0.9 }), mats);
      const alloy = track(new THREE.MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.35, metalness: 0.8 }), mats);
      const headlamp = track(new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xfff0b3, emissiveIntensity: 0.9 }), mats);
      const taillamp = track(new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0xb0102f, emissiveIntensity: 0.7 }), mats);
      const trimDark = track(new THREE.MeshStandardMaterial({ color: 0x2a2f42, roughness: 0.6 }), mats);

      const extrude = (pts: [number, number][], depth: number, bevel = 0.06) => {
        const s = new THREE.Shape();
        s.moveTo(pts[0][0], pts[0][1]);
        for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
        s.closePath();
        const g = track(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 4 }), geos);
        g.translate(0, 0, -depth / 2);
        return g;
      };

      // Lower body (side profile, x = length)
      const body = new THREE.Mesh(
        extrude([[-1.95, 0.32], [-2.02, 0.62], [-1.98, 0.98], [-1.7, 1.06], [1.05, 1.06], [1.86, 0.9], [2.02, 0.66], [1.96, 0.32]], 1.62, 0.1),
        paint,
      );
      car.add(body);
      // Glass cabin
      car.add(new THREE.Mesh(extrude([[-1.62, 1.02], [-1.38, 1.5], [0.32, 1.5], [1.0, 1.02]], 1.44, 0.04), glass));
      // Roof panel
      car.add(new THREE.Mesh(extrude([[-1.36, 1.45], [-1.32, 1.56], [0.28, 1.56], [0.36, 1.45]], 1.5, 0.04), paint));
      // Bumpers / sills
      const sill = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.08, 1.86), geos), trimDark);
      sill.position.set(0, 0.36, 0);
      car.add(sill);

      // Lamps
      for (const z of [-0.55, 0.55]) {
        const h = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.12, 0.34), geos), headlamp);
        h.position.set(2.06, 0.8, z);
        car.add(h);
        const t = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.14, 0.3), geos), taillamp);
        t.position.set(-2.08, 0.82, z);
        car.add(t);
      }

      // Wheels
      const tyreG = track(new THREE.CylinderGeometry(0.37, 0.37, 0.28, 24), geos);
      const rimG = track(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 16), geos);
      for (const [x, z] of [[1.25, 0.82], [1.25, -0.82], [-1.28, 0.82], [-1.28, -0.82]] as const) {
        const w = new THREE.Group();
        const tyre = new THREE.Mesh(tyreG, rubber);
        const rimM = new THREE.Mesh(rimG, alloy);
        w.add(tyre, rimM);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, 0.37, z);
        car.add(w);
      }

      // Learner "L" roof sign
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffb800";
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "#161a2b";
      ctx.font = `800 96px ${getComputedStyle(document.documentElement).getPropertyValue("--font-montserrat") || "Arial"}, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("L", 64, 70);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const signMat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), mats);
      const sign = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.42, 0.42), geos), [trimDark, signMat, trimDark, trimDark, trimDark, trimDark]);
      sign.position.set(-0.5, 1.82, 0);
      const stand = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.2, 0.06), geos), trimDark);
      stand.position.set(-0.5, 1.62, 0);
      car.add(sign, stand);

      // Soft contact shadow (texture, cheaper than shadow maps)
      const sc = document.createElement("canvas");
      sc.width = sc.height = 128;
      const sctx = sc.getContext("2d")!;
      const grd = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grd.addColorStop(0, "rgba(22,26,43,0.45)");
      grd.addColorStop(1, "rgba(22,26,43,0)");
      sctx.fillStyle = grd;
      sctx.fillRect(0, 0, 128, 128);
      const shadowTex = new THREE.CanvasTexture(sc);
      const shadowMat = track(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }), mats);
      const shadow = new THREE.Mesh(track(new THREE.PlaneGeometry(5.6, 3.4), geos), shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.01;
      scene.add(shadow);

      car.rotation.y = -0.65;
      const resize = () => {
        const { width, height } = el.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);

      // Interaction: drag to spin, with inertia
      let velocity = 0;
      let dragging = false;
      let lastX = 0;
      const down = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        renderer.domElement.setPointerCapture(e.pointerId);
      };
      const move = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        car.rotation.y += dx * 0.01;
        shadow.rotation.z = car.rotation.y;
        velocity = dx * 0.01;
        if (reduce) renderer.render(scene, camera);
      };
      const up = () => (dragging = false);
      renderer.domElement.addEventListener("pointerdown", down);
      renderer.domElement.addEventListener("pointermove", move);
      renderer.domElement.addEventListener("pointerup", up);
      renderer.domElement.addEventListener("pointercancel", up);

      let visible = true;
      const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
      io.observe(el);

      let raf = 0;
      let last = performance.now();
      const loop = (t: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        if (!visible || document.hidden) return;
        if (!dragging) {
          velocity *= 0.94;
          car.rotation.y += 0.32 * dt + velocity;
        }
        car.position.y = Math.sin(t / 900) * 0.015; // idle suspension
        shadow.rotation.z = car.rotation.y;
        renderer.render(scene, camera);
      };
      renderer.render(scene, camera);
      onReady?.();
      if (!reduce) raf = requestAnimationFrame(loop);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        geos.forEach((g) => g.dispose());
        mats.forEach((m) => m.dispose());
        tex.dispose();
        shadowTex.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className={className} aria-label="3D model of a learner car. Drag to rotate." role="img" />;
}
