import * as THREE from 'three';
import { COLORS } from './layout.js';
import {
  plasterTexture, brickTexture, fibroTexture, concreteTexture, gateTexture, leafTexture, clayTileTexture, asphaltTexture,
} from './textures.js';
import {
  blockTexture, basketTexture, woodTileTexture, stoneTexture, chapiscoTexture, cobogoTexture,
  latticeTexture, floorTexture, grimeTexture, signTexture, whiteTileTexture,
} from './facadeTextures.js';

/** Mesma imagem usada como relevo (sem correção de cor). */
function bumpOf(map) {
  const t = map.clone();
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Biblioteca de materiais por chave ("paint:cream", "brick", "gate:blue"…), criada sob demanda e reaproveitada.
 * @returns {(key:string) => THREE.Material}
 */
export function createMaterialLibrary() {
  const tex = {
    plaster: plasterTexture(),
    brick: brickTexture(),
    fibro: fibroTexture(),
    concrete: concreteTexture(),
    gate: gateTexture(),
    leaf: leafTexture(),
    clay: clayTileTexture(),
    asphalt: asphaltTexture(),
    block: blockTexture(),
    basket: basketTexture(),
    woodtile: woodTileTexture(),
    stone: stoneTexture(),
    chapisco: chapiscoTexture(),
    cobogo: cobogoTexture(),
    lattice: latticeTexture(),
    floor: floorTexture(),
    drip: grimeTexture('drip'),
    base: grimeTexture('base'),
    sign: signTexture(),
    tile: whiteTileTexture(),
  };
  const bump = {
    plaster: bumpOf(tex.plaster), brick: bumpOf(tex.brick), block: bumpOf(tex.block), basket: bumpOf(tex.basket),
    stone: bumpOf(tex.stone), floor: bumpOf(tex.floor), chapisco: bumpOf(tex.chapisco), clay: bumpOf(tex.clay),
    fibro: bumpOf(tex.fibro),
  };
  const cache = new Map();
  const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...opts });

  const GATES = { blue: '#3f6fa3', green: '#3d7a55', brown: '#6b4a32', white: '#e6e6e0', red: '#a8443a', gray: '#6d7275' };

  /** @param {string} key */
  function make(key) {
    const [kind, arg] = key.split(':');
    switch (kind) {
      case 'paint': return std({ map: tex.plaster, bumpMap: bump.plaster, bumpScale: 0.6, color: COLORS[arg] || arg });
      case 'block': return std({ map: tex.block, bumpMap: bump.block, bumpScale: 3 });
      case 'basket': return std({ map: tex.basket, bumpMap: bump.basket, bumpScale: 2, roughness: 0.55 });
      case 'woodtile': return std({ map: tex.woodtile, roughness: 0.5 });
      case 'stone': return std({ map: tex.stone, bumpMap: bump.stone, bumpScale: 4 });
      case 'stonewhite': return std({ map: tex.block, bumpMap: bump.block, bumpScale: 2, color: new THREE.Color(1.55, 1.46, 1.32) }); // pedra clara em placas
      case 'chapisco': return std({ map: tex.chapisco, bumpMap: bump.chapisco, bumpScale: 5 });
      case 'cobogo': return std({ map: tex.cobogo });
      case 'tilewhite': return std({ map: tex.tile, roughness: 0.3 });
      case 'sign': return std({ map: tex.sign, roughness: 0.7 });
      case 'lattice': return std({ map: tex.lattice, color: arg, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 });
      case 'grime': {
        const m = std({ map: tex[arg], transparent: true, depthWrite: false, roughness: 1 });
        m.userData.noCast = true;
        return m;
      }
      case 'recess': return std({ color: '#3b3732', roughness: 1 });
      case 'shade': return std({ map: tex.plaster, color: '#8d857a', roughness: 1 });
      case 'wood': return std({ map: tex.plaster, color: arg, roughness: 0.65 });
      case 'alu': return std({ color: '#d5d8d8', roughness: 0.35, metalness: 0.55 });
      case 'pipe': return std({ color: '#cfcdc6', roughness: 0.5 });
      case 'clay': return std({ map: tex.clay, bumpMap: bump.clay, bumpScale: 3, color: '#c89380', side: THREE.DoubleSide });
      case 'asphalt': return std({ map: tex.asphalt, color: '#ffffff' });
      case 'sidewalk': return std({ map: tex.concrete, color: '#e0ded8' });
      case 'curb': return std({ map: tex.concrete, color: '#e2ddd2' });
      case 'stripe': return std({ color: '#e8e2c8', roughness: 0.7 });
      case 'awning': return std({ color: arg || '#8d9294', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
      case 'rollup': return std({ map: tex.gate, color: arg || '#6b4a32', roughness: 0.55, metalness: 0.4 });
      case 'barra': return std({ map: tex.plaster, color: arg });
      case 'brick': return std({ map: tex.brick, bumpMap: bump.brick, bumpScale: 3, color: arg === 'dim' ? '#6f6863' : '#cbbdb4' });
      case 'mortar': return std({ map: tex.concrete, color: '#c9c4ba' });
      case 'fibro': return std({ map: tex.fibro, bumpMap: bump.fibro, bumpScale: 4, color: arg === 'red' ? '#c98b72' : '#d2d0cb', side: THREE.DoubleSide });
      case 'slab': return std({ map: tex.concrete, color: '#f1eee6' });
      case 'floor': return std({ map: tex.floor, bumpMap: bump.floor, bumpScale: 1.5 });
      case 'dirt': return std({ map: tex.concrete, color: '#b5ad9f' });
      case 'ground': return std({ map: tex.leaf, color: '#a9b98a' });
      case 'drain': return std({ color: '#3a3833', roughness: 1 });
      case 'glass': return std({ color: '#465560', roughness: 0.18, metalness: 0.25 });
      case 'frame': return std({ color: '#c8c8c2', roughness: 0.5, metalness: 0.5 });
      case 'iron': return std({ color: arg || '#2a2a2a', roughness: 0.55, metalness: 0.45 });
      case 'gate': return std({ map: tex.gate, color: GATES[arg] || arg, roughness: 0.55, metalness: 0.15 });
      case 'tank': return std({ color: '#2f6fb8', roughness: 0.5 });
      case 'rebar': return std({ color: '#6b4630', roughness: 0.8, metalness: 0.4 });
      case 'wire': {
        const m = std({ color: '#141414', roughness: 0.6 });
        m.userData.noCast = false;
        return m;
      }
      case 'trunk': return std({ color: '#5b4733' });
      case 'leaf': return std({ map: tex.leaf, color: arg || '#ffffff', flatShading: true });
      case 'plastic': return std({ color: arg, roughness: 0.6 });
      case 'cloth': return std({ color: arg, side: THREE.DoubleSide });
      default: throw new Error(`Material desconhecido: ${key}`);
    }
  }

  return (key) => {
    if (!cache.has(key)) cache.set(key, make(key));
    return cache.get(key);
  };
}
