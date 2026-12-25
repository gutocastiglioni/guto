import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { buildWorld } from './world/buildWorld.js';
import { ALLEY, START, groundAt } from './world/layout.js';
import { loadCharacter } from './player/loadCharacter.js';
import { PlayerController, crampedAt } from './player/controller.js';
import { CameraRig } from './player/cameraRig.js';
import { cameraScenery } from './player/cameraScenery.js';
import { Items } from './player/items.js';
import { Interaction } from './player/interaction.js';
import { headingToYaw, moveVector } from './player/math.js';
import { Input } from './input/input.js';
import { createHud } from './ui/hud.js';
import { floorAt } from './combat/arena.js';
import { Combat } from './combat/combat.js';
import { createCombatHud } from './ui/combatHud.js';
import { createScoreBoard } from './ui/scoreBoard.js';
import { createHighscores } from './score/highscores.js';

const hud = createHud();

/** Detecta WebGL antes de montar a cena (sem WebGL, mostra o erro na tela). */
function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Inicia o jogo: renderer, mundo, física, personagem, câmera e laço principal.
 */
async function start() {
  if (!hasWebGL()) {
    hud.error('Seu navegador ou placa de vídeo não liberou WebGL. Ative a aceleração de hardware e recarregue.');
    return;
  }
  const mobile = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.domElement.id = 'game';
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#c6d8ee', 150, 1400);
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 12000);

  const { world, collider, sunDir } = buildWorld(scene);
  const octree = new Octree();
  octree.fromGraphNode(collider);
  world.remove(collider);
  const lowest = Math.min(...ALLEY.map((a) => groundAt(a.x, a.z)));
  const opaque = cameraScenery(world.children.filter((o) => o.isMesh && !o.isInstancedMesh && !o.geometry.index), ALLEY, lowest);

  scene.add(new THREE.HemisphereLight('#dbe9f8', '#b3a48c', 2.1));
  const sun = new THREE.DirectionalLight('#fff3df', 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  const S = 28;
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 180 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const spawn = new THREE.Vector3(START.x, groundAt(START.x, START.z) + 0.05, START.z);
  const yaw = headingToYaw(START.heading);
  hud.loading('Carregando o personagem…');
  let character;
  try {
    character = await loadCharacter(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  } catch (err) {
    hud.error('Não foi possível carregar o personagem. Confira a conexão e recarregue a página.');
    console.error('[beco] falha ao carregar o personagem', err?.message);
    return;
  }
  scene.add(character.root);
  character.ground = floorAt;
  const player = new PlayerController(octree, spawn, yaw + Math.PI);
  const rig = new CameraRig(camera, [octree, opaque], yaw, character.limbs);
  const input = new Input(renderer.domElement, hud.touch);
  const items = new Items(octree, ALLEY);
  scene.add(items.root);
  const interaction = new Interaction({ player, character, items, octree });
  const fightHud = createCombatHud(hud);
  const board = createScoreBoard(createHighscores());
  let ended = false; // acabou a briga: o próximo "jogar" recomeça
  const combat = new Combat({ player, character, interaction, items, octree }, (event, data) => {
    if (event === 'win' || event === 'lose') {
      ended = true;
      document.exitPointerLock?.();
      setPaused(true);
    }
    fightHud.notify(event, data);
    if (event === 'win' || event === 'lose') board.finish(data.score);
  });
  scene.add(combat.root);
  renderer.compile(Combat.samples(), camera, scene); // sem isto o primeiro robô de cada tipo daria uma travada

  /** Pede o Pointer Lock; se o navegador recusar, o arrasto com o mouse continua girando a câmera. */
  const lockRefused = () => {
    if (!input.freeMouse) hud.hint('Mouse preso indisponível: arraste com o botão pressionado para olhar.');
    input.freeMouse = true;
  };
  const lockPointer = () => {
    try {
      const req = renderer.domElement.requestPointerLock();
      req?.catch?.(lockRefused);
    } catch {
      lockRefused();
    }
  };
  let paused = true;
  const setPaused = (p) => {
    paused = p;
    input.clear();
    hud.setPaused(p);
  };
  /** Sai da pausa; o mouse só é preso quando o pedido veio de clique/tecla (o controle não dispensa o gesto). */
  const resume = (lock) => {
    if (board.busy) return;
    if (ended) respawn();
    board.close();
    setPaused(false);
    if (lock && !mobile) lockPointer();
  };
  const respawn = () => { ended = false; player.reset(); character.settle(); interaction.reset(); combat.reset(); rig.yaw = yaw; };
  hud.onPlay(() => resume(true));
  hud.onReset(respawn);
  // no celular a lista de teclas fica escondida: os botões vão na própria mensagem
  const padHelp = mobile ? 'A pula, X soca, B chuta, RB esquiva, LB pega, RT corre, Start pausa. ' : '';
  window.addEventListener('gamepadconnected', () => hud.hint(paused ? `Controle conectado. ${padHelp}Aperte A para jogar.` : 'Controle conectado.'));
  window.addEventListener('gamepaddisconnected', () => hud.hint('Controle desconectado.'));
  const btnPause = document.getElementById('btnPause');
  btnPause.addEventListener('pointerdown', (e) => { e.preventDefault(); setPaused(true); });
  btnPause.addEventListener('click', (e) => { if (e.detail === 0) setPaused(true); }); // teclado
  renderer.domElement.addEventListener('click', () => {
    if (!paused && !mobile && document.pointerLockElement !== renderer.domElement) lockPointer();
  });
  document.addEventListener('pointerlockerror', lockRefused);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) input.freeMouse = false;
    if (!mobile && !document.pointerLockElement && !paused) setPaused(true);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || (e.code === 'Escape' && !document.pointerLockElement)) {
      if (paused) hud.play(); else { document.exitPointerLock?.(); setPaused(true); }
    }
    if (e.code === 'KeyR' && !paused) respawn();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) setPaused(true); });
  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // Ganchos só no modo dev, para testes automatizados no navegador.
  if (import.meta.env.DEV) window.__beco = { renderer, scene, player, rig, input, world, groundAt, character, items, interaction, combat, isPaused: () => paused, setPaused };

  let lastTime = performance.now();
  const tick = () => {
    const now = performance.now();
    const real = Math.min(0.05, (now - lastTime) / 1000);
    const dt = paused ? real : real * combat.pace;
    lastTime = now;
    const { pressed } = input.poll(real);
    if (board.busy) board.pad(input.pad);
    else if (pressed.start && !paused) { document.exitPointerLock?.(); setPaused(true); }
    else if (paused && (pressed.start || pressed.jump)) resume(false);
    else if (!paused && pressed.reset) respawn();
    if (!paused) {
      const look = input.consumeLook();
      rig.rotate(look.dx, look.dy);
      rig.zoom(input.consumeZoom());
      const { ax, ay, run } = input.axes();
      const move = interaction.update(dt, moveVector(rig.yaw, ax, ay), input.consumeActions());
      combat.update(dt, real);
      player.update(dt, move, run && !interaction.target, input.consumeJump() && !character.action.name);
      items.step(dt);
    }
    const feet = player.feet;
    character.root.position.copy(feet);
    character.root.rotation.y = player.facing;
    character.guard.course = player.course;
    character.holding = Boolean(interaction.held);
    character.cramped = player.speed < 0.1 && crampedAt(octree, feet);
    character.animate(paused ? 0 : dt, paused ? 0 : player.speed, player.onFloor, player.velocity.y);
    interaction.carry(paused ? 0 : dt);
    hud.offer(interaction.offer, interaction.held, input.pad.connected);
    rig.fighting = combat.alive.some((e) => e.pos.distanceTo(feet) < 9);
    rig.fallen = character.action.down;
    const dist = rig.update(feet, real);
    character.root.visible = dist > 0.55;

    sun.target.position.copy(feet);
    sun.position.copy(feet).addScaledVector(sunDir, 80);
    renderer.render(scene, camera);
    fightHud.update(combat, paused ? 0 : real);
    requestAnimationFrame(tick);
  };
  hud.ready(mobile);
  tick();
}

start().catch((err) => {
  hud.error('Não foi possível montar o cenário. Recarregue a página.');
  console.error('[beco] falha ao iniciar', err?.message);
});
