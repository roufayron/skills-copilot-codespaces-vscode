import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = './assets/';

// Binary assets may be shipped as base64 text (<file>.b64.txt) where a host serves no binary types.
// Try that first, fall back to the original file; the loaders then read a blob: URL.
const blobCache = new Map();
export async function resolveUrl(url) {
  if (blobCache.has(url)) return blobCache.get(url);
  const p = (async () => {
    try {
      const r = await fetch(url + '.b64.txt');
      if (r.ok) {
        const txt = (await r.text()).trim();
        const bin = Uint8Array.from(atob(txt), (c) => c.charCodeAt(0));
        return URL.createObjectURL(new Blob([bin]));
      }
    } catch (e) { /* fall back to the original file */ }
    return url;
  })();
  blobCache.set(url, p);
  return p;
}

export const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const fbxLoader = new FBXLoader(manager);
const hdrLoader = new HDRLoader(manager);

let maxAniso = 8;
export function setMaxAnisotropy(a) { maxAniso = a; }

const texCache = new Map();
export function tex(name, { srgb = false, repeat = true } = {}) {
  const key = name + (srgb ? ':s' : '');
  if (texCache.has(key)) return texCache.get(key);
  const t = texLoader.load(BASE + 'tex/' + name + '.webp');
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  texCache.set(key, t);
  return t;
}

// PBR set: <name>_diff / _nor_gl / _arm
export function pbr(name) {
  return { map: tex(name + '_diff', { srgb: true }), normal: tex(name + '_nor_gl'), arm: tex(name + '_arm') };
}

const gltfCache = new Map();
export function gltf(name) {
  if (!gltfCache.has(name)) {
    gltfCache.set(name, resolveUrl(BASE + 'models/' + name + '.glb').then((u) => new Promise((res, rej) => gltfLoader.load(u, res, undefined, rej))));
  }
  return gltfCache.get(name);
}

export function fbx(path) {
  return resolveUrl(BASE + path).then((u) => new Promise((res, rej) => fbxLoader.load(u, res, undefined, rej)));
}

export function hdr(path) {
  return resolveUrl(BASE + path).then((u) => new Promise((res, rej) => hdrLoader.load(u, res, undefined, rej)));
}

export function image(path) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = BASE + path; });
}
