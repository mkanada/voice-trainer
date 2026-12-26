# Roteiro

## Pronto
- [x] Treino com barras, voz ao vivo e resultado por frase
- [x] Aprender a afinar: 21 lições em cinco grupos
- [x] Metrônomo percussivo na contagem
- [x] Gravação e conjunto no próprio aparelho
- [x] Publicação, instalação no celular (PWA), atualização automática e uso sem internet
- [x] Treino sem fone: "Ouvir e repetir" e "Cantar só com a batida"
- [x] Várias músicas no app e importação de MusicXML, só no aparelho

## Falta testar
- [ ] Sincronia do conjunto com voz humana, em Android real
- [ ] iPhone: no Safari e instalado na tela de início
- [ ] Lições com alguém que desafina de verdade
- [ ] Volume e timbre do metrônomo
- [ ] Treino sem fone em celular real: volume do alto-falante e da batida, também no iPhone
- [ ] Música importada longa, com várias estrofes, em celular real

Até aqui, os testes no navegador usaram um cantor simulado. Os scripts desses testes não estão no repositório; `npm test` cobre as regras puras.

## Próximos passos
1. [x] Ativar o R2 (25/12/2026)
2. [x] Decidir quem ouve as gravações individuais
3. [x] Construir a [central](central.md), para quarteto
4. [ ] Testar o grupo com pessoas e celulares reais

## Voltar depois: cancelamento de eco (cantar junto, sem fone)
Pedido do Maurício em 26/12/2026: retomar esta ideia. O celular tentaria apagar do microfone o que ele mesmo toca, como no viva-voz (`echoCancellation: true` em `js/audio.js`).

- **A favor:** a pessoa cantaria junto com a música, sem fone.
- **Riscos:** é feito para fala; pode cortar ou distorcer notas longas, justamente quando a voz e o som tocado têm a mesma nota. Varia de aparelho para aparelho.
- **Como testar, em celular real:** (1) calado, com a música tocando: tem de dar "Não ouvi a sua voz"; (2) cantando certo; (3) cantando errado de propósito. Comparar com o fone.
- Só vira opção se passar nos três. Mesmo assim, não serviria para gravar sem ouvir antes como fica a voz.

## Depois: lado do regente
- [x] Distribuir músicas ao grupo
- [x] Mudar o tom da música para caber no grupo
- [ ] Acompanhar o progresso de cada um
- [ ] Coral: muitas pessoas na mesma voz, com mistura por naipe
- [ ] Avaliar leitura de partitura em PDF ou foto (erra e exige revisão)
