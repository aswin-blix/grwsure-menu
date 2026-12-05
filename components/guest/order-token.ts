import {
  AmbientLight, CylinderGeometry, DirectionalLight, Group, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, SphereGeometry, TorusGeometry, WebGLRenderer,
} from "three";

// The serving dish on the order status page. It turns once when the page opens and each
// time the status changes, and lifts its lid when the order is served. Between those
// moments it draws nothing, so it costs no battery while the guest waits.

const TURN_SECONDS = 2.2;

export function mountOrderToken(canvas: HTMLCanvasElement, box: HTMLElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 2.9, 10.5);
  camera.lookAt(0, 0.7, 0);
  scene.add(new AmbientLight(0xffffff, 1.3));
  const light = new DirectionalLight(0xffffff, 2);
  light.position.set(3, 6, 5);
  scene.add(light);

  const group = new Group();
  scene.add(group);
  const steel = new MeshStandardMaterial({ color: 0xdfe5ee, metalness: 0.85, roughness: 0.25 });
  const saffron = new MeshStandardMaterial({ color: 0xf28c1b, metalness: 0.55, roughness: 0.3 });
  const plate = new Mesh(new CylinderGeometry(2.3, 2.05, 0.16, 64), steel);
  const lip = new Mesh(new TorusGeometry(2.3, 0.07, 16, 80), steel);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.08;
  const lid = new Group();
  const dome = new Mesh(new SphereGeometry(1.75, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), saffron);
  dome.position.y = 0.1;
  const knob = new Mesh(new SphereGeometry(0.2, 24, 16), steel);
  knob.position.y = 1.95;
  lid.add(dome, knob);
  group.add(plate, lip, lid);

  let frame = 0, disposed = false, turnStart = performance.now(), turnFrom = 0, lift = 0, liftTarget = 0;
  function fit() {
    const width = box.clientWidth, height = box.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    wake();
  }
  function draw(now: number) {
    frame = 0;
    if (disposed) return;
    const t = Math.min(1, (now - turnStart) / (TURN_SECONDS * 1000));
    group.rotation.y = turnFrom + (1 - Math.pow(1 - t, 3)) * Math.PI * 2;
    lift += (liftTarget - lift) * 0.07;
    lid.position.y = lift * 1.6;
    lid.rotation.z = lift * 0.35;
    renderer.render(scene, camera);
    if (t < 1 || Math.abs(liftTarget - lift) > 0.002) wake();
  }
  function wake() { if (!frame && !disposed) frame = requestAnimationFrame(draw); }
  const resize = new ResizeObserver(fit);
  resize.observe(box);
  fit();

  return {
    /** Call when the order's status changes: one more turn, and the lid up once served. */
    update(served: boolean) {
      turnFrom = group.rotation.y % (Math.PI * 2);
      turnStart = performance.now();
      liftTarget = served ? 1 : 0;
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      scene.traverse(object => { if (object instanceof Mesh) object.geometry.dispose(); });
      steel.dispose();
      saffron.dispose();
      renderer.dispose();
    },
  };
}
