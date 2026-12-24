import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const file = readFileSync(new URL('../../models/personagem/animacoes.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
/** Animações reais do jogo, lidas do GLB. */
export const clips = gltf.animations;
