import {
  AmbientLight, BoxGeometry, DirectionalLight, Group, InstancedMesh, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PointLight, Scene, WebGLRenderer,
} from "three";

// The homepage's 3D QR code. Loaded only after the page is ready, and only on devices that
// can afford it (see qr-stage.tsx). It draws a frame only while something is moving: the
// opening assembly, a pointer over the stage, or the page scrolling.

const ASSEMBLE_SECONDS = 2.4;
const ease = (t: number) => 1 - Math.pow(1 - t, 4);

export function mountQrScene(canvas: HTMLCanvasElement, stage: HTMLElement, bits: string, size: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 400);
  scene.add(new AmbientLight(0xffffff, 1.5));
  const key = new DirectionalLight(0xffffff, 1.6);
  key.position.set(-10, 14, 30);
  scene.add(key);
  const warm = new PointLight(0xf28c1b, 260, 90);
  warm.position.set(26, -22, 10);
  scene.add(warm);

  const group = new Group();
  scene.add(group);
  const plateSize = size + 6; // three light modules of quiet zone on every side
  const plate = new Mesh(new BoxGeometry(plateSize, plateSize, 1.2), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }));
  plate.position.z = -0.9;
  const rim = new Mesh(new BoxGeometry(plateSize + 1.2, plateSize + 1.2, 0.8), new MeshStandardMaterial({ color: 0xf28c1b, roughness: 0.4 }));
  rim.position.z = -1.5;
  group.add(plate, rim);

  const cells: number[] = [];
  for (let i = 0; i < bits.length; i++) if (bits[i] === "1") cells.push(i);
  const tiles = new InstancedMesh(
    // Full-width, shallow tiles and an even light keep the code readable by a phone camera.
    new BoxGeometry(1, 1, 0.45),
    new MeshStandardMaterial({ color: 0x14213d, roughness: 0.6, metalness: 0 }),
    cells.length,
  );
  group.add(tiles);
  const from = cells.map(() => ({
    x: (Math.random() - 0.5) * 90, y: (Math.random() - 0.5) * 70, z: 20 + Math.random() * 60,
    spin: Math.random() * 6, delay: Math.random() * 0.9,
  }));
  const dummy = new Object3D();
  function placeTiles(seconds: number) {
    cells.forEach((cell, k) => {
      const x = (cell % size) - (size - 1) / 2;
      const y = (size - 1) / 2 - Math.floor(cell / size);
      const f = from[k];
      const t = ease(Math.min(1, Math.max(0, (seconds - f.delay) / 1.5)));
      dummy.position.set(f.x + (x - f.x) * t, f.y + (y - f.y) * t, f.z * (1 - t));
      dummy.rotation.set(f.spin * (1 - t), f.spin * (1 - t), 0);
      dummy.updateMatrix();
      tiles.setMatrixAt(k, dummy.matrix);
    });
    tiles.instanceMatrix.needsUpdate = true;
  }

  let targetX = 0, targetY = 0, frame = 0, visible = true, disposed = false;
  let started = performance.now();
  function fit() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Keep the whole plate in view with a margin, whatever the stage's shape.
    const fitHeight = plateSize * 1.28, fitWidth = (plateSize * 1.18) / camera.aspect;
    camera.position.z = Math.max(fitHeight, fitWidth) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.updateProjectionMatrix();
    wake();
  }
  function draw(now: number) {
    frame = 0;
    if (disposed || !visible) return;
    const seconds = (now - started) / 1000;
    if (seconds <= ASSEMBLE_SECONDS + 0.1) placeTiles(seconds);
    group.rotation.y += (targetX - group.rotation.y) * 0.08;
    group.rotation.x += (targetY - group.rotation.x) * 0.08;
    renderer.render(scene, camera);
    const moving = Math.abs(targetX - group.rotation.y) > 0.001 || Math.abs(targetY - group.rotation.x) > 0.001;
    if (seconds <= ASSEMBLE_SECONDS + 0.1 || moving) wake();
  }
  function wake() { if (!frame && !disposed) frame = requestAnimationFrame(draw); }

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 0.5;
    targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 0.36;
    wake();
  };
  const onLeave = () => { targetX = targetY = 0; wake(); };
  // On phones there is no pointer to follow, so the code leans a little as the page scrolls.
  const onScroll = () => {
    if (window.matchMedia("(hover:hover)").matches) return;
    const rect = stage.getBoundingClientRect();
    const middle = (rect.top + rect.height / 2) / window.innerHeight - 0.5;
    targetY = Math.max(-0.3, Math.min(0.3, middle * 0.5));
    wake();
  };
  stage.addEventListener("pointermove", onPointer);
  stage.addEventListener("pointerleave", onLeave);
  window.addEventListener("scroll", onScroll, { passive: true });
  const resize = new ResizeObserver(fit);
  resize.observe(stage);
  const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
  watch.observe(stage);
  fit();

  return {
    replay() { started = performance.now(); wake(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      stage.removeEventListener("pointermove", onPointer);
      stage.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      resize.disconnect();
      watch.disconnect();
      scene.traverse(object => {
        if (object instanceof Mesh) { object.geometry.dispose(); (object.material as MeshStandardMaterial).dispose(); }
      });
      renderer.dispose();
    },
  };
}
