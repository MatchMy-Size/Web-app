import {
  ACESFilmicToneMapping, Box3, DirectionalLight, Group, Mesh, OrthographicCamera,
  PMREMGenerator, Scene, Vector3, WebGLRenderer, type MeshStandardMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { frontAngle } from './garment-models';

function disposeModel(model: Group) {
  const materials = new Set<MeshStandardMaterial>();
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) materials.add(material);
  });
  const maps = new Set([...materials].map(material => material.normalMap));
  for (const map of maps) {
    map?.dispose();
    map?.image?.close?.();
  }
  materials.forEach(material => material.dispose());
}

// The browser owns one renderer, even when the grid has ten visible cards.
// Draw only on load and during a turn. The canvas moves to the active card.
export function createGarmentStage() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const camera = new OrthographicCamera(-.595, .595, .595, -.595, .05, 10);
  camera.position.z = 4;
  const pivot = new Group();
  scene.add(pivot);
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const lighting = generator.fromScene(room, .04);
  scene.environment = lighting.texture;
  scene.environmentIntensity = .39;
  room.dispose();
  generator.dispose();

  function light(x: number, y: number, z: number, color: number, intensity: number) {
    const source = new DirectionalLight(color, intensity);
    source.position.set(x, y, z);
    scene.add(source);
  }
  light(-4, 5, 3, 0xfff5e8, 2.43);
  light(2, 1, 3, 0xe3ebff, .78);
  light(2, 2, -3, 0xfff4df, 2.62);

  let frame = 0;
  let model: Group | undefined;
  const draw = () => {
    if (!model || !canvas.parentElement) return;
    const size = Math.min(960, Math.round(canvas.parentElement.clientWidth * Math.min(devicePixelRatio, 2)));
    if (!size) return;
    if (canvas.width !== size) renderer.setSize(size, size, false);
    renderer.render(scene, camera);
  };
  const observer = new ResizeObserver(draw);

  function turn(angle: number, animate: boolean) {
    cancelAnimationFrame(frame);
    if (!model) return;
    const start = pivot.rotation.y;
    const delta = Math.atan2(Math.sin(angle - start), Math.cos(angle - start));
    const duration = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 360 : 0;
    const begin = performance.now();
    const tick = (now: number) => {
      const t = duration ? Math.min(1, Math.max(0, now - begin) / duration) : 1;
      pivot.rotation.set(.115, start + delta * (1 - (1 - t) ** 3), 0);
      draw();
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    tick(begin);
  }

  async function mount(container: HTMLElement, url: string, signal: AbortSignal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Garment unavailable');
    const result = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    if (signal.aborted) {
      disposeModel(result.scene);
      return;
    }
    model = result.scene;
    const box = new Box3().setFromObject(model, true);
    const size = box.getSize(new Vector3());
    const scale = 1 / Math.max(size.x, size.y, size.z);
    model.scale.setScalar(scale);
    model.position.copy(box.getCenter(new Vector3())).multiplyScalar(-scale);
    pivot.rotation.set(.115, frontAngle, 0);
    pivot.add(model);
    container.append(canvas);
    observer.observe(container);
    draw();
  }

  function clear() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.remove();
    if (model) {
      pivot.remove(model);
      disposeModel(model);
      model = undefined;
    }
  }

  return {
    canvas, mount, turn, clear,
    dispose() {
      clear();
      lighting.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
