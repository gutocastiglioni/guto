import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from '../../models/personagem/personagem.glb?url';
import clipsUrl from '../../models/personagem/animacoes.glb?url';
import { Character } from './character.js';

/**
 * Baixa o personagem e as animações dele (arquivos do próprio site) e monta o boneco animável.
 * @param {number} anisotropy filtro da textura suportado pela placa
 * @returns {Promise<Character>} rejeita se algum arquivo não puder ser lido
 */
export async function loadCharacter(anisotropy) {
  const loader = new GLTFLoader();
  const [gltf, motions] = await Promise.all([loader.loadAsync(modelUrl), loader.loadAsync(clipsUrl)]);
  gltf.scene.traverse((node) => {
    if (node.material?.map) node.material.map.anisotropy = anisotropy;
  });
  return new Character(gltf.scene, motions.animations);
}
