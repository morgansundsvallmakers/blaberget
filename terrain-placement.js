import * as THREE from 'three';
import { modelLibrary, placementLibrary, parse, disposeScene } from './model-library.js?v=4';
import { applyModelUp } from './model-orientation.js';

const $ = (id) => document.getElementById(id);
const panel = $('terrain-placement-panel');
const status = $('tp-status');
const buttons = {
  move: $('tp-move'),
  left: $('tp-left'),
  right: $('tp-right'),
  duplicate: $('tp-duplicate'),
  delete: $('tp-delete')
};
const placed = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let selected = null;
let helper = null;
let placement = null;
let enabled = false;
let pointerStart = null;

const say = (message) => { status.textContent = message; };
const finite = (value) => Number.isFinite(value) && Math.abs(value) < 10000;

function toRecord(item) {
  return {
    id: item.id,
    modelId: item.modelId,
    name: item.name,
    x: item.root.position.x,
    z: item.root.position.z,
    rotation: item.root.rotation.y,
    created: item.created
  };
}

async function save(item) {
  await placementLibrary.save(toRecord(item));
}

function clearHelper() {
  if (!helper) return;
  helper.removeFromParent();
  helper.geometry.dispose();
  helper.material.dispose();
  helper = null;
}

function updateUI() {
  const hasSelection = Boolean(selected);
  for (const button of Object.values(buttons)) button.disabled = !hasSelection;
  buttons.move.classList.toggle('active', placement?.mode === 'move');
  panel.hidden = !enabled;
}

function select(item) {
  selected = item || null;
  clearHelper();
  if (selected) {
    helper = new THREE.BoxHelper(selected.root, 0xffd66b);
    helper.material.depthTest = false;
    helper.renderOrder = 20;
    selected.root.parent.add(helper);
  }
  updateUI();
}

function updateHelper() {
  if (helper && selected) helper.update();
}

async function instantiate(record) {
  const model = await modelLibrary.get(record.modelId);
  if (!model) throw new Error('Modellen saknas i 3D-biblioteket.');
  const gltf = await parse(await model.blob.arrayBuffer());
  const root = new THREE.Group();
  root.name = record.name || model.name;
  root.userData.terrainPlacementId = record.id;
  // The chosen local model axis points to terrain +Y; yaw remains on the root.
  const orientation = new THREE.Group();
  orientation.add(gltf.scene);
  applyModelUp(orientation, gltf.scene, model.upAxis);
  root.add(orientation);
  root.rotation.y = record.rotation || 0;
  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return {
    id: record.id,
    modelId: record.modelId,
    name: record.name || model.name,
    root,
    orientation,
    modelScene:gltf.scene,
    created: record.created || Date.now()
  };
}

function setPointer(event, camera, canvas) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(
    (event.clientX - rect.left) / rect.width * 2 - 1,
    -(event.clientY - rect.top) / rect.height * 2 + 1
  );
  raycaster.setFromCamera(pointer, camera);
}

function terrainHit(event, camera, canvas, terrain) {
  setPointer(event, camera, canvas);
  return raycaster.intersectObject(terrain, false)[0] || null;
}

function placedHit(event, camera, canvas) {
  setPointer(event, camera, canvas);
  const hits = raycaster.intersectObjects(placed.map((item) => item.root), true);
  if (!hits.length) return null;
  let object = hits[0].object;
  while (object && !object.userData.terrainPlacementId) object = object.parent;
  return object ? placed.find((item) => item.id === object.userData.terrainPlacementId) || null : null;
}

async function placeAt(item, x, z, heightAt) {
  item.root.position.set(x, 0, z);
  item.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(item.root);
  const minY = box.isEmpty() ? 0 : box.min.y;
  item.root.position.y = heightAt(x, z) - minY;
  item.root.updateMatrixWorld(true);
  updateHelper();
  await save(item);
}

function removeItem(scene, item) {
  clearHelper();
  scene.remove(item.root);
  disposeScene(item.root);
  const index = placed.indexOf(item);
  if (index >= 0) placed.splice(index, 1);
  if (selected === item) selected = null;
  updateUI();
}

export async function setupTerrainPlacement({ scene, camera, canvas, terrain, heightAt, setOverview, getMode }) {
  const records = await placementLibrary.list();
  let loaded = 0;
  let missing = 0;

  for (const record of records) {
    if (!record || typeof record.id !== 'string' || typeof record.modelId !== 'string' ||
        !finite(record.x) || !finite(record.z) || !finite(record.rotation)) continue;
    try {
      const item = await instantiate(record);
      scene.add(item.root);
      placed.push(item);
      await placeAt(item, record.x, record.z, heightAt);
      item.root.rotation.y = record.rotation;
      item.root.updateMatrixWorld(true);
      loaded += 1;
    } catch {
      missing += 1;
    }
  }

  if (missing) {
    enabled = true;
    updateUI();
    say(loaded + ' objekt laddade. ' + missing + ' kunde inte laddas eftersom modellen saknas.');
  }

  window.addEventListener('blaberget-model-orientation-changed', async (event) => {
    const {modelId,upAxis}=event.detail||{};
    for(const item of placed.filter(p=>p.modelId===modelId)){
      applyModelUp(item.orientation,item.modelScene,upAxis);
      await placeAt(item,item.root.position.x,item.root.position.z,heightAt);
    }
  });

  window.addEventListener('blaberget-place-model', (event) => {
    const detail = event.detail || {};
    if (!detail.modelId) return;
    const observerButton = document.querySelector('#place-person');
    if (observerButton?.getAttribute('aria-pressed') === 'true') observerButton.click();
    if (getMode() !== 'overview') setOverview();
    enabled = true;
    placement = { mode: 'add', modelId: detail.modelId, name: detail.name };
    select(null);
    say('Klicka på terrängen för att placera ' + (detail.name || 'modellen') + '.');
    canvas.style.cursor = 'crosshair';
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (getMode() !== 'overview') return;
    if (document.querySelector('#place-person')?.getAttribute('aria-pressed') === 'true') return;
    pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });

  canvas.addEventListener('pointercancel', () => { pointerStart = null; });

  canvas.addEventListener('pointerup', async (event) => {
    if (getMode() !== 'overview' || !pointerStart || event.pointerId !== pointerStart.id) return;
    const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    pointerStart = null;
    if (moved > 6) return;

    try {
      if (placement) {
        const hit = terrainHit(event, camera, canvas, terrain);
        if (!hit) { say('Klicka inom terrängen.'); return; }

        if (placement.mode === 'add') {
          const record = {
            id: crypto.randomUUID(),
            modelId: placement.modelId,
            name: placement.name,
            x: hit.point.x,
            z: hit.point.z,
            rotation: 0,
            created: Date.now()
          };
          const item = await instantiate(record);
          scene.add(item.root);
          placed.push(item);
          await placeAt(item, hit.point.x, hit.point.z, heightAt);
          select(item);
          say('Objektet placerat.');
        } else if (placement.mode === 'move' && selected) {
          await placeAt(selected, hit.point.x, hit.point.z, heightAt);
          say('Objektet flyttat.');
        }

        placement = null;
        canvas.style.cursor = '';
        updateUI();
        return;
      }

      const hit = placedHit(event, camera, canvas);
      select(hit);
      if (hit) {
        enabled = true;
        updateUI();
        say('Valt: ' + hit.name);
      } else if (enabled) {
        say('Inget terrängobjekt valt.');
      }
    } catch (error) {
      say(error.message || String(error));
      placement = null;
      canvas.style.cursor = '';
      updateUI();
    }
  });

  buttons.move.addEventListener('click', () => {
    if (!selected) return;
    if (getMode() !== 'overview') setOverview();
    placement = placement?.mode === 'move' ? null : { mode: 'move' };
    canvas.style.cursor = placement ? 'crosshair' : '';
    say(placement ? 'Klicka på en ny plats för objektet.' : 'Flyttning avbruten.');
    updateUI();
  });

  for (const [button, delta] of [[buttons.left, -15], [buttons.right, 15]]) {
    button.addEventListener('click', async () => {
      if (!selected) return;
      selected.root.rotation.y += THREE.MathUtils.degToRad(delta);
      selected.root.updateMatrixWorld(true);
      updateHelper();
      await save(selected);
      say('Rotation: ' + Math.round(THREE.MathUtils.radToDeg(selected.root.rotation.y)) + '°.');
    });
  }

  buttons.duplicate.addEventListener('click', async () => {
    if (!selected) return;
    try {
      const record = {
        id: crypto.randomUUID(),
        modelId: selected.modelId,
        name: selected.name,
        x: selected.root.position.x + 1,
        z: selected.root.position.z + 1,
        rotation: selected.root.rotation.y,
        created: Date.now()
      };
      const item = await instantiate(record);
      scene.add(item.root);
      placed.push(item);
      await placeAt(item, record.x, record.z, heightAt);
      item.root.rotation.y = record.rotation;
      await save(item);
      select(item);
      say('Objektet duplicerat.');
    } catch (error) {
      say(error.message || String(error));
    }
  });

  buttons.delete.addEventListener('click', async () => {
    if (!selected) return;
    const item = selected;
    await placementLibrary.remove(item.id);
    removeItem(scene, item);
    say('Objektet borttaget.');
  });

  $('tp-close').addEventListener('click', () => {
    placement = null;
    canvas.style.cursor = '';
    select(null);
    enabled = false;
    updateUI();
  });

  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && placement) {
      placement = null;
      canvas.style.cursor = '';
      say('Placering avbruten.');
      updateUI();
    }
  });

  updateUI();
}