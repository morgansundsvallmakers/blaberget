import * as THREE from 'three';

// Model-local axis that points toward terrain/world +Y.
export const UP_OPTIONS = new Set(['auto', '+x', '-x', '+y', '-y', '+z', '-z']);

export function upDirection(value) {
  return UP_OPTIONS.has(value) ? value : 'auto';
}

export function applyModelUp(group, source, requested = 'auto') {
  group.rotation.set(0, 0, 0);
  let axis = upDirection(requested);
  if (axis === 'auto') {
    const box = new THREE.Box3().setFromObject(source);
    const size = box.getSize(new THREE.Vector3());
    axis = !box.isEmpty() && size.x > 0 && size.z > 0 &&
      size.y < Math.min(size.x, size.z) * 0.3 ? '+z' : '+y';
  }
  switch (axis) {
    case '-y': group.rotation.x = Math.PI; break;
    case '+z': group.rotation.x = -Math.PI / 2; break;
    case '-z': group.rotation.x = Math.PI / 2; break;
    case '+x': group.rotation.z = Math.PI / 2; break;
    case '-x': group.rotation.z = -Math.PI / 2; break;
  }
  return axis;
}
