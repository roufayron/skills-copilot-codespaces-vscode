// Keep only the horse (mount_*) skeleton and animations of the rigged Cavalry (civ-clone/models-realistic-cc0, CC0):
// the standalone horses use the same bone names, so their clips are retargeted from these at load time.
import { NodeIO } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
const io = new NodeIO();
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
for (const n of root.listNodes()) { if (n.getMesh()) n.setMesh(null); if (n.getSkin()) n.setSkin(null); }
for (const a of root.listAnimations()) for (const c of a.listChannels()) { const t = c.getTargetNode(); if (!t || !t.getName().startsWith('mount_')) { c.getSampler()?.dispose(); c.dispose(); } }
for (const n of root.listNodes()) if (!n.getName().startsWith('mount_') && n.listChildren().length === 0 && n.getName() !== 'cavalry') n.dispose();
for (const x of [...root.listMeshes(), ...root.listSkins(), ...root.listMaterials(), ...root.listTextures()]) x.dispose();
await doc.transform(prune());
await io.write(process.argv[3], doc);
