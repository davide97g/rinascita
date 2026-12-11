// Prepara i modelli Quaternius (CC0) dai pack già scompattati in ~/Downloads/quaternius:
//   nature/                 Stylized Nature MegaKit [Standard]
//   fantasy-props-megakit/  Fantasy Props MegaKit [Standard]
//
//   bun tools/prep.ts [cartella dei pack]
//
// Uscita in art/models/: nature.glb (alberi con la versione da lontano `__lod`, cespugli, sottobosco, rocce) e
// props.glb (barili, casse, secchi per officine e isole). Un nodo radice per modello, col suo nome. Texture a 512 px,
// niente normal map (non si vedono a questa scala e pesano), geometrie compresse con meshopt (MeshoptDecoder nel gioco).
import { NodeIO, Document, type Primitive } from '@gltf-transform/core';
import { mergeDocuments, prune, dedup, unpartition, meshopt, weld, simplifyPrimitive } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'child_process';
import { mkdirSync, readFileSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { homedir, tmpdir } from 'os';

const SRC = process.argv[2] ?? join(homedir(), 'Downloads/quaternius');
const OUT = join(import.meta.dir, '../art/models');
mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const tmp = mkdtempSync(join(tmpdir(), 'prep-'));

export const NATURE = [
  'CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5',
  'Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5',
  'TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3',
  'Bush_Common', 'Bush_Common_Flowers',
  'Fern_1', 'Plant_1', 'Plant_1_Big', 'Clover_1', 'Clover_2',
  'Flower_3_Group', 'Flower_4_Group', 'Mushroom_Common', 'Mushroom_Laetiporus',
  'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3',
];
export const PROPS = ['Barrel', 'Crate_Wooden', 'Bucket_Metal', 'Shelf_Simple', 'Workbench_Drawers', 'Anvil'];

let resized = 0;
async function shrink(doc: Document, max: number) {
  for (const m of doc.getRoot().listMaterials()) {
    m.setNormalTexture(null);
    m.setMetallicRoughnessTexture(null);
    m.setOcclusionTexture(null);
  }
  await doc.transform(prune());
  for (const t of doc.getRoot().listTextures()) {
    // foglie rosse degli alberi contorti (anche nei cespugli): si usa la maschera bianca, il gioco le tinge di verde
    if (/Leaves_TwistedTree_C/.test(t.getName() + (t.getURI() ?? ''))) t.setImage(new Uint8Array(readFileSync(join(SRC, 'nature/Textures/Leaves_TwistedTree.png'))));
    const img = t.getImage();
    if (!img) continue;
    // con trasparenza (foglie, fiori, erba) restano PNG, il resto diventa JPEG
    const alpha = /leaf|leaves|flower|grass|clover|fern|plant/i.test(t.getName() + (t.getURI() ?? ''));
    const f = join(tmp, `t${resized++}.png`);
    await Bun.write(f, img);
    const out = alpha ? f : f.replace('.png', '.jpg');
    execFileSync('sips', ['-Z', String(max), ...(alpha ? [] : ['-s', 'format', 'jpeg', '-s', 'formatOptions', '80', '--out', out]), f], { stdio: 'ignore' });
    t.setImage(new Uint8Array(readFileSync(out)));
    if (!alpha) t.setMimeType('image/jpeg').setURI((t.getURI() || t.getName()).replace(/\.png$/i, '') + '.jpg');
  }
}

/** Chiome da lontano: tiene una "carta" di foglie su tante (componenti connesse), un po' più grande. */
function thinCards(p: Primitive, keep: number) {
  const idx = p.getIndices()!, pos = p.getAttribute('POSITION')!;
  const n = pos.getCount();
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (a: number): number => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const ia = idx.getArray()!;
  for (let t = 0; t < ia.length; t += 3) {
    const a = find(ia[t]), b = find(ia[t + 1]), c = find(ia[t + 2]);
    parent[b] = a;
    parent[c] = a;
  }
  const comps = new Map<number, number[]>();
  for (let t = 0; t < ia.length; t += 3) {
    const r = find(ia[t]);
    if (!comps.has(r)) comps.set(r, []);
    comps.get(r)!.push(t);
  }
  const out: number[] = [];
  const v = [0, 0, 0];
  let k = 0;
  for (const tris of comps.values()) {
    if ((k++ * keep) % 1 >= keep && comps.size > 4) continue;
    const verts = new Set<number>();
    for (const t of tris) for (let e = 0; e < 3; e++) verts.add(ia[t + e]);
    const c = [0, 0, 0];
    for (const i of verts) {
      pos.getElement(i, v);
      c[0] += v[0]; c[1] += v[1]; c[2] += v[2];
    }
    for (let e = 0; e < 3; e++) c[e] /= verts.size;
    const sc = (1 / Math.sqrt(keep)) * 0.85;
    for (const i of verts) {
      pos.getElement(i, v);
      pos.setElement(i, [c[0] + (v[0] - c[0]) * sc, c[1] + (v[1] - c[1]) * sc, c[2] + (v[2] - c[2]) * sc]);
    }
    for (const t of tris) out.push(ia[t], ia[t + 1], ia[t + 2]);
  }
  idx.setArray(new Uint32Array(out));
}

async function pack(dir: string, names: string[], file: string, lodOf: (n: string) => number) {
  const doc = new Document();
  doc.createBuffer();
  const scene = doc.createScene(file);
  const add = async (name: string, as: string, lod: number) => {
    const src = await io.read(join(dir, `${name}.gltf`));
    if (lod) {
      // corteccia da lontano: solo posizioni (le cuciture delle UV impediscono di semplificare), poi giù di brutto;
      // il gioco rimette normali e UV costanti
      for (const m of src.getRoot().listMeshes())
        for (const p of m.listPrimitives())
          if (!/leaf|leaves/i.test(p.getMaterial()?.getName() ?? '')) for (const sem of p.listSemantics()) if (sem !== 'POSITION') p.setAttribute(sem, null);
      await src.transform(weld());
      for (const m of src.getRoot().listMeshes())
        for (const p of m.listPrimitives()) {
          if (/leaf|leaves/i.test(p.getMaterial()?.getName() ?? '')) thinCards(p, lod);
          else simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.06, error: 0.12, lockBorder: false });
        }
    }
    const map = mergeDocuments(doc, src);
    const root = doc.createNode(as);
    for (const s of src.getRoot().listScenes()) for (const n of s.listChildren()) root.addChild(map.get(n) as ReturnType<Document['createNode']>);
    scene.addChild(root);
  };
  for (const name of names) {
    await add(name, name, 0);
    const l = lodOf(name);
    if (l) await add(name, `${name}__lod`, l);
  }
  for (const s of doc.getRoot().listScenes()) if (s !== scene) s.dispose();
  doc.getRoot().setDefaultScene(scene);
  await shrink(doc, 512);
  await doc.transform(dedup(), prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(join(OUT, file), doc);
}

await pack(join(SRC, 'nature/glTF'), NATURE, 'nature.glb', (n) => (/Tree|Pine/.test(n) ? 0.22 : 0));
await pack(join(SRC, 'fantasy-props-megakit/Exports/glTF'), PROPS, 'props.glb', () => 0);
console.log(execFileSync('ls', ['-la', OUT]).toString());
