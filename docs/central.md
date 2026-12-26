# Central de gravações

Cada integrante manda a sua voz e ouve o conjunto com a voz dos outros. Primeira versão: quarteto, até 12 pessoas por grupo.

## Uso
1. O regente abre o **link de regente**, cria o grupo e toca em "Convidar pessoas".
2. O cantor abre o convite e informa só o nome. Sem senha.
3. Depois de cantar a música inteira, ouve a gravação e toca em **Enviar para o grupo**. Abaixo de 80% de acerto, o app avisa e a pessoa escolhe.
4. Em "Ouvir o conjunto", cada gravação tem o seu volume. O som do app completa as vozes que faltam.
5. **A música que o regente escolhe vai sozinha para o grupo**, também ao importar. Sem internet, vai quando ela voltar; a tela inicial dele mostra a situação. "Mandar para o grupo" serve para enviar sem escolher.
6. O celular de cada integrante procura músicas novas ao abrir o app, ao voltar para ele e a cada minuto na tela inicial ou na lista de músicas. Elas aparecem em "Trocar de música"; a música que a pessoa está treinando não é trocada.
7. O regente pode **mudar o tom** (até 6 tons, ou 12 meios tons, acima ou abaixo) em "Trocar de música", ouvindo antes de confirmar. A versão nova vai para o grupo e substitui a antiga; as gravações feitas no tom antigo são apagadas, depois de um aviso. Nas músicas que vêm no app, a original continua na lista, com as suas gravações.
8. Música tirada do grupo só volta se o regente a escolher ou mandar de novo.

## Quem pode o quê
| Ação | Cantor | Regente |
|---|---|---|
| Ouvir as gravações de todos | sim | sim |
| Apagar ou acertar o tempo de uma gravação | só a sua | qualquer uma |
| Mandar ou tirar músicas, mudar o tom | não | sim |
| Tirar pessoas, trocar o convite, apagar o grupo | não | sim |

Sair do grupo, ou ser tirado, apaga as gravações da pessoa. Apagar o grupo apaga tudo.

## Como é feita
- `server/api.js`, no mesmo endereço do app, em `/api/`. Áudios no R2 (privado); grupos, integrantes, músicas e registro das gravações no D1 (`migrations/`).
- Convite e acesso são códigos sorteados; o banco guarda só o resumo (hash) deles. O convite vai depois do `#` do link, que o navegador não manda ao servidor.
- Criar grupo exige o segredo `REGENTE_KEY`. Para trocar: `npx wrangler secret put REGENTE_KEY`. O link é `https://…/#regente=CHAVE`.
- A mistura é feita no celular. Os áudios baixados ficam guardados e tocam sem internet.
- Mudou o banco? Crie outro arquivo em `migrations/` e rode `npx wrangler d1 migrations apply DB --remote` antes de publicar.
- `npm start` serve só o app. Para usar a central no computador: `npx wrangler d1 migrations apply DB --local` e `npx wrangler dev --var REGENTE_KEY:teste`.

## Limites
12 MB por gravação (cerca de 8 minutos), 100 músicas por grupo, 20 grupos e 9 GB no total, para não passar dos 10 GB grátis do R2.

## Cuidados
- **Quem tem o convite entra.** Se o link vazar, o regente troca e tira quem não é do grupo.
- **Aparelho novo ou dados apagados:** a pessoa entra de novo pelo convite, como outra pessoa, e o regente tira a antiga. Se for o regente quem perder o acesso, hoje só dá para resolver direto no banco.
- **iPhone:** o app instalado não enxerga o que foi feito no Safari. Instale primeiro e cole o convite em "Meu grupo".
- **Sincronia:** no teste simulado, com atrasos de 50 e 200 ms, o erro ficou em até 20 ms. Aparelhos reais podem variar mais.
- **Privacidade:** se houver menores no grupo, combinar com os responsáveis.
