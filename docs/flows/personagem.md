# Personagem no jogo

Tela única (o jogo). Sem rota nova, sem cadastro, sem chamadas a servidores externos. O GLB leva a aparência de
uma pessoa real (modelado a partir de fotos) e pode ser baixado por quem abrir o jogo publicado.

## Fluxo
1. Abre a página → "Carregando o personagem…", botão Jogar desabilitado.
2. GLB carregado (`models/personagem/personagem.glb`, arquivo do próprio site) → botão Jogar liberado.
3. Falha no carregamento → mensagem na tela pedindo para recarregar; sem botões.

## Estados do corpo
Parado (respira e pisca) · andando · correndo · no ar (pulo ou queda).

## Critérios de aceite (cada um é um teste em `tests/character.test.js`)
- Todo osso que a animação usa existe no GLB.
- Pernas em oposição; cada braço vai contra a perna do mesmo lado; joelho não dobra para trás.
- Braços abaixados e cotovelos dobrando para a frente.
- A sola fica no chão durante a passada (sem afundar nem flutuar).
- Andar (2,8 m/s) usa o clipe `andar` de `animacoes.glb` lido no ritmo do corpo: sem tranco nas pisadas; o primeiro passo
  sai na hora, com um pé já no ar, e o pé de apoio arrasta menos de 10 cm.
- Correr (6,5 m/s) usa o clipe `correr` do mesmo jeito. O pulo ainda é por fórmula.
- Soco (F / X), chute (G / B) e pegar ou soltar (E / LB; no toque, botões Socar, Chutar e Pegar): só com o pé no chão (a voadora é a exceção),
  sem andar nem pular no meio; os dois últimos botões apertados cedo demais esperam a vez. Contra a parede o golpe volta sem atravessar. Com um item no chão à frente (até 1,2 m), o chute passa baixo
  e o item sai quando o pé encosta nele. Durante os golpes cada pé assenta no piso, inclusive na ladeira.
- Itens (bola, garrafa, pedra): a até 1,7 m aparece o convite; ele anda até o item, abaixa e a mão fecha nele. Mexer no direcional
  desiste. Com item na mão não há gestos parado. "Voltar ao início" devolve os itens ao lugar.
- Câmera: uma esfera de 0,18 m anda da cabeça até a posição pedida e para antes de encostar em parede, muro, telha, beiral ou poste
  (física + peças visíveis de `cameraScenery.js`). Com ele caído, recua e mira o chão; sem espaço atrás, sobe até vê-lo inteiro.
- Enquadramento: o corpo inteiro (mãos e pés incluídos) fica na tela de 360x800 a 2560x1080; perto de parede a mira baixa e a
  lente abre de 62° até 80° (90° em tela em pé). Com a câmera a menos de ~1,9 m, a cabeça e o tronco ficam e os pés ou o
  chute podem sair. Encostado na parede, a câmera sobe em vez de colar na cabeça (`src/player/framing.js`, `tests/framing.test.js`).
- Um quadro solto fora do chão (degrau) não vira pose de pulo; um pulo vira.
- Animação (`tests/animation.test.js`): parado respira, troca o pé de apoio, olha em volta, pisca, muda a
  expressão e, após 4 s (e sem parede a menos de 0,62 m), faz um gesto por vez (cabelo, ombros, pulso, barba, olhar para trás, espreguiçar, nuca);
  andar interrompe o gesto sem tranco; braços nunca passam de 0,6 m para o lado; quadril e ombros giram ao andar;
  o pé apoiado não patina; correndo há fase de voo; voltar ao início não agacha; o corpo inclina ao arrancar, frear e curvar; agacha ao aterrissar; cabelo e camiseta balançam com atraso.
- Corpo de 2 m (altura do dono do personagem): malha, cápsula, câmera e passada na mesma escala.
- Controle físico (`tests/gamepad.test.js`): analógico esquerdo/direcional anda (proporcional à inclinação),
  direito gira a câmera, A pula (e começa o jogo), RT corre, RB esquiva, Start pausa/continua, Y volta ao início;
  folga do analógico não move; botão segurado vale um aperto só.
