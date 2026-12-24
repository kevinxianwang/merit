import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';

const canvas = document.querySelector('canvas');
const status = document.querySelector('#status');

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 20);
  camera.position.set(0, .72, 3.5);
  camera.lookAt(0, .70, 0);
  const ambient = new THREE.HemisphereLight(0xfff9f1, 0xe6d7c7, 2.15);
  const key = new THREE.DirectionalLight(0xfff7ec, 1.50);
  key.position.set(-3, 4, 4);
  const fill = new THREE.DirectionalLight(0xf1f5ff, .68);
  fill.position.set(3, 2, 2);
  scene.add(ambient, key, fill);
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    const aspect = width / Math.max(1, height);
    const halfHeight = Math.max(.78, .45 / aspect);
    Object.assign(camera, { left: -halfHeight * aspect, right: halfHeight * aspect, top: halfHeight, bottom: -halfHeight });
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  const gltf = await new GLTFLoader().loadAsync('./merit-boy.glb');
  const boy = gltf.scene;
  scene.add(boy);
  const mixer = new THREE.AnimationMixer(boy);
  const actions = Object.fromEntries(gltf.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  const idle = actions.Idle;
  if (!idle || !actions.IdleScratch || !actions.ClickPeace) throw Error('The character file is missing a performance.');
  let active = null;
  let scratchAt = performance.now() + nextDelay() * 1000;
  function nextDelay() { return 20 + Math.random() * 25; }
  idle.play();
  function gesture(name) {
    if (active) return;
    const action = actions[name];
    active = action;
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.setEffectiveWeight(1).play().crossFadeFrom(idle, .14, false);
    canvas.dataset.action = name;
  }
  mixer.addEventListener('finished', ({ action }) => {
    if (action !== active) return;
    idle.enabled = true;
    idle.setEffectiveWeight(1).play().crossFadeFrom(action, .15, false);
    active = null;
    canvas.dataset.action = 'Idle';
    scratchAt = performance.now() + nextDelay() * 1000;
  });
  let pointer = null;
  canvas.addEventListener('pointerdown', e => {
    if (pointer || e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, previous: e.clientX, dragged: false };
    canvas.setPointerCapture(e.pointerId);
  });
  function move(e) {
    if (pointer?.id !== e.pointerId) return;
    if (!pointer.dragged && Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 6) pointer.dragged = true;
    if (pointer.dragged) {
      boy.rotation.y += (e.clientX - pointer.previous) * 2 * Math.PI / Math.max(260, Math.min(680, canvas.clientWidth));
      pointer.previous = e.clientX;
      canvas.dataset.rotation = boy.rotation.y.toFixed(4);
    }
  }
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', e => {
    if (pointer?.id !== e.pointerId) return;
    move(e);
    const tap = !pointer.dragged;
    pointer = null;
    if (tap) gesture('ClickPeace');
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, e => { if (pointer?.id === e.pointerId) pointer = null; });
  }
  canvas.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) gesture('ClickPeace'); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); boy.rotation.y += (e.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12;
      canvas.dataset.rotation = boy.rotation.y.toFixed(4);
    }
  });
  canvas.dataset.action = 'Idle';
  canvas.dataset.rotation = '0';
  status.hidden = true;
  let previous = performance.now();
  document.addEventListener('visibilitychange', () => { previous = performance.now(); });
  renderer.setAnimationLoop(now => {
    const dt = document.hidden ? 0 : Math.max(0, (now - previous) / 1000);
    previous = now;
    mixer.update(dt);
    if (!document.hidden && !active && now >= scratchAt) gesture('IdleScratch');
    renderer.render(scene, camera);
  });
}
start().catch(error => {
  console.error(error);
  status.textContent = 'Could not open the character. Check WebGL and the local model file, then reload.';
});
