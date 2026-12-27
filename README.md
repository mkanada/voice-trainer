# Treino de Vozes (protótipo)

PWA para cantores de coral ou quarteto treinarem a própria voz, sem precisar ler partitura.
O app toca as vozes, ouve o microfone e diz se é para subir ou descer. Tudo roda no aparelho; as gravações só saem dele se a pessoa as enviar para o grupo.

- `npm start`: abre em http://localhost:5199 neste computador.
- `npm run celular`: abre no Android ligado por USB (com a depuração USB ativada).
- `npm run publicar`: testa e publica em https://treino-de-vozes.zywny-aprendizado.workers.dev (Cloudflare).
- `npm run versao`: carimba o `sw.js` com a versão atual (o `publicar` já faz isso).
- `npm test`: testa a detecção de tom, a avaliação e a música.
- `npm run test:central`: testa a central (grupos e gravações) neste computador.
- `npm run musica`: gera de novo `app/songs/noite-feliz.json`.

## Documentação
- [Objetivos](docs/objetivos.md): para que serve, para quem e os princípios
- [Decisões](docs/decisoes.md): o que foi decidido, por quê e o que está em aberto
- [Como funciona](docs/arquitetura.md): arquivos, detecção, sincronia e formato da música
- [Central de gravações](docs/central.md): grupos, convites, envio e custos
- [Roteiro](docs/roteiro.md): o que está pronto e o que falta

A harmonia de "Noite Feliz" foi escrita só para teste.

## Licença
[MIT](LICENSE): pode usar, modificar e distribuir, mantendo o aviso de autoria.
Não valem para ela a soundfont [TimGM6mb](app/sf/TimGM6mb.copyright) (GPL-2) e a biblioteca [SpessaSynth](app/vendor/spessasynth.LICENSE) (Apache-2.0).
