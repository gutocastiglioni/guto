# GUTO's Moderns Life (pasta `guto`, pacote `beco-serra-3d`)

Beat 'em up web em 3ª pessoa contra robôs que parodiam IAs famosas, num beco de Serra/ES recriado em escala real
(Google Earth, rumo 262°; coordenadas em `data/coordenadas.md`, só local). Comandos em `.claude/quality.json`.

## Stack
- Vite + three.js (JavaScript puro, sem backend, sem banco, sem login, sem dados pessoais).
- Física: `Octree` + `Capsule` de `three/examples/jsm/math` (colisores simples separados do visual).
- Cenário procedural (texturas em canvas). Assets: o personagem riggado em `models/personagem/personagem.glb`
  e as animações prontas dele em `animacoes.glb` (Tripo, passadas para o esqueleto por `tools/anim.py`; a levantada é de `tools/levantar.py`)
  (refazer com `bash models/personagem/tools/gerar.sh`; conferir poses em `/models/personagem/ver.html`).

## Mapa do código
- `src/world/layout.js` — planta real em metros no sistema do mundo (x = leste, z = sul, origem = ponto do link, sem rotação),
  traçada sobre a imagem 2D do Earth: linha central do beco (`ALLEY`), avenida, casas como polígonos, muros, árvores, `groundAt`.
  Mexer aqui para corrigir medidas; `tests/layout.test.js` confere que nada invade o beco.
- `src/world/polygon.js` — paredes, lajes, recuos e eixos de plantas poligonais.
- `src/world/buildings.js` — casas por polígono, telhados (4 águas, 2 águas, 1 água, laje), fachadas do beco e da avenida, muros.
- `src/world/scenery.js` — piso do beco, chão da quadra, avenida (calçadas, meio-fio, pista), paredes invisíveis.
- `src/world/surroundings.js` — bairro, árvores e mato, fios, serras e Mestre Álvaro.
- `src/player/` — personagem (2 m; `pose.js` = passada, pulo e inércia, `idle.js` = vida
  parado e gestos, `clips.js` = andar e correr do GLB no ritmo do corpo, `actions.js` = golpes, esquiva e reações (trechos dos clipes, ritmo), `combos.js` = sequências,
  `guard.js` = guarda e passo de lado, `reel.js` = levar dano, ser arremessado e desmaiar,
  `legs.js` = leva o pé ao piso e ao item no chute, `cameraScenery.js` = telhas, beirais e postes que a câmera não atravessa,
  `framing.js` = mira, lente e desvio que mantêm o corpo na tela em qualquer proporção,
  `interaction.js` = botões → golpes e itens, `items.js` = bola, garrafa e pedra com física, `character.js` = aplica nos ossos,
  `loadCharacter.js` = carrega o GLB), controlador físico, câmera com colisão, funções puras de movimento.
- `src/combat/` — a briga: `roster.js` (elenco, HP, dano: mexer aqui para balancear ou criar inimigo), `arena.js` (ondas `ZONES`,
  caminho e piso), `enemy.js` (estados de cada robô), `combat.js` (golpes, HP, combo, pontos), `parts.js` (peças e pernas), `rig.js` (molas
  que cedem ao golpe, placas que soltam, corpo mole), `physics.js` (pontos e hastes: queda, quique, parede), `debris.js` (peças no chão)
  e os corpos `humanoid.js`, `dog.js`, `drone.js`; `effects.js` = faíscas, fumaça, tiros e nomes. O que quebra e quando: `BREAKS` em `enemy.js`. Tela em `src/ui/combatHud.js`.
  Conferir em dev: `/models/robos/ver.html` (poses), `/models/robos/golpe.html` (tira de quadros de um golpe) e `models/robos/drive.js` (joga sozinho quadro a quadro).
- `src/score/highscores.js` — 10 melhores no `localStorage`; `src/ui/scoreBoard.js` = lista e iniciais no cartão.
- `src/input/` — `input.js` (teclado, mouse com Pointer Lock e fallback de arrasto, joystick de toque) e
  `gamepad.js` (controle físico).
- `data/` — capturas de referência do Google Earth: só consulta local, não publicar nem commitar.

## Comandos
- dev: `npm run dev` (porta 5173) · testes: `npm test` · build: `npm run build`
- Ganchos de teste no navegador só em dev: `window.__beco`.
