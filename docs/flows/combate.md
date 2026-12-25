# Combate (GUTO's Moderns Life)

Tela única. Sem rede e sem cadastro; só o placar (3 iniciais e pontos) fica gravado, na memória do próprio aparelho. Os inimigos são paródias de IAs famosas, sem logotipos.

## Fluxo
1. Jogar → Guto começa na avenida, em frente ao Tai Bar e à boca do beco (`START`); segurar para frente entra no beco.
2. Cinco áreas (`ZONES`): avenida, entrada, meio, descida e fim do beco. Área limpa devolve 35 de HP e manda seguir pelo beco.
3. Último robô desligado → "GUTO venceu as IAs!". HP zerado → "GUTO caiu". O botão recomeça do zero; R e "Voltar ao início" também.

4. Entrou nos 10 melhores → escreve 3 iniciais (toque, teclado ou controle), grava e vê o placar com a linha dele acesa. "Recordes" abre o placar a qualquer hora na pausa.

## Placar (`tests/highscores.test.js`)
- `localStorage`, chave `guto.recordes.v1`; 10 linhas, maior primeiro; no empate, quem fez antes fica na frente; zero ponto não entra.
- Memória estragada é ignorada; bloqueada ou cheia, o placar vale até fechar a página e a tela avisa.
- Recomeçar no meio (R ou "Voltar ao início") descarta a partida, sem gravar.

## Critérios de aceite (`tests/combat.test.js`)
- Todas as ondas dão para vencer; nenhum robô sai da área nem fica preso; no máximo dois atacam por vez; todo o elenco aparece.
- Soco e chute acertam uma vez por golpe, só quem está na frente e ao alcance; o chute e o terceiro golpe seguido derrubam.
- Todo ataque é avisado por olhos vermelhos; depois de levar um golpe, Guto tem 0,7 s sem levar outro.
- O tiro do drone para na parede; depois de atirar, ele desce ao alcance do braço.
- Item chutado num robô machuca.
- Dano nos robôs (`tests/robot-damage.test.js`): a junta mais perto do golpe cede para o lado dele, também nos blindados; chute e terceiro golpe seguido arremessam (o robô sai do chão, bate na parede sem atravessar, cai e levanta); placas, um membro e o pescoço quebram conforme o HP cai; no último golpe o corpo se separa em peças, que somem depois de uns 15 s (no máximo 64 no chão).
- Na briga a câmera vai para o ombro, sem atravessar parede (`tests/camera.test.js`).
