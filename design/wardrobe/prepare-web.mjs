// Optional optimisation pass for the per-garment exports. Run in a working copy.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, weld } from '@gltf-transform/functions';
import validator from 'gltf-validator';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('./models/', import.meta.url);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const name of (await readdir(directory)).filter(name => name.endsWith('.glb')).sort()) {
  const file = new URL(name, directory);
  const doc = await io.readBinary(await readFile(file));
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      if (!primitive.getMaterial()?.getNormalTexture()) {
        primitive.setAttribute('TEXCOORD_0', null);
        primitive.setAttribute('TANGENT', null);
      }
    }
  }
  await doc.transform(
    dedup(), flatten(), join({ keepNamed: false }), weld(), prune(),
    quantize({ quantizePosition: 15, quantizeNormal: 12, quantizeTexcoord: 14, quantizationVolume: 'scene' })
  );
  const bytes = await io.writeBinary(doc);
  const { issues } = await validator.validateBytes(bytes, { uri: name });
  if (issues.numErrors || issues.numWarnings) throw Error(name + ' ' + JSON.stringify(issues.messages));
  await writeFile(file, bytes);
  console.log(name, bytes.length);
}
