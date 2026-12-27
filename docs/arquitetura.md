# Como funciona

App em `app/`, em JavaScript puro, sem etapa de compilação. A única biblioteca de fora é a que lê a soundfont (veja [Sons](#sons)). A central de gravações, em `server/api.js`, está descrita em [central.md](central.md). Os arquivos marcados com ● não usam tela nem som e são cobertos por `npm test`.

| Arquivo | Função |
|---|---|
| `js/app.js` | telas e fluxo do treino, resultado, ajustes |
| `js/audio.js` | toca as vozes, metrônomo, mistura do conjunto, volume geral e captura do microfone |
| `js/sound.js` ● | timbres do app, famílias de instrumentos e escala do volume |
| `js/bank.js` ● | lê a soundfont e gera o áudio das notas |
| `js/soundfont.js` | qual soundfont usar (a do app ou a do aparelho) e notas já geradas |
| `js/worklet.js` | recebe as amostras do microfone na linha de áudio |
| `js/pitch.js` ● | descobre a nota cantada |
| `js/scoring.js` ● | compara com a música, tolerâncias, atraso |
| `js/pulse.js` ● | onde cai a batida e a ordem de "Ouvir e repetir" |
| `js/roll.js` | desenha as barras e a linha da voz |
| `js/lesson.js` ● | regras das lições |
| `js/trainer.js` | telas das lições |
| `js/recording.js` ● | gravação alinhada ao relógio de áudio |
| `js/store.js` | gravações e músicas importadas, no aparelho (IndexedDB) |
| `js/musicxml.js` ● | lê MusicXML e monta a música |
| `js/stanzas.js` ● | pausa entre as estrofes |
| `js/key.js` ● | tom da música (subir e descer) |
| `js/songs.js` | telas "Músicas" e "Conferir a música" |
| `js/ensemble.js` | tela "Ouvir o conjunto" |
| `js/group.js` | grupo: entrar, sincronizar, enviar e baixar; tela "Meu grupo" |
| `js/codec.js` ● | compressão da voz para o envio |
| `js/pwa.js` | botão de instalar e atualização automática |
| `sw.js` | guarda cada versão inteira no aparelho, para abrir sem internet |

## Instalação e atualização
- `npm run publicar` carimba o `sw.js` (`tools/versao.mjs`) com a lista de arquivos e uma versão tirada do conteúdo. Não há número para mudar à mão; depois de publicar, inclua o `sw.js` no commit.
- O app procura versão nova ao abrir, ao voltar para a frente, quando a internet volta e a cada 30 minutos.
- A versão nova é baixada inteira e só entra na **tela inicial**, sem interromper treino nem perder gravação. Sem internet, vale a versão guardada.
- Em `localhost` o `sw.js` não usa a cópia guardada. Para testar o uso sem internet, abra por `http://127.0.0.1:5199`.

## Sons
Há os seis timbres do app, feitos com osciladores, e os instrumentos de uma soundfont.

- A do app é a `sf/TimGM6mb.sf2` (6 MB, GPL-2; aviso em `sf/TimGM6mb.copyright`). Ela é baixada ao abrir o app e fica numa cópia própria (`som`), fora das versões do `sw.js`, para não baixar de novo a cada atualização. **Para trocá-la, mude também o nome do arquivo.**
- A pessoa pode escolher outra do aparelho (`.sf2`, `.sf3` ou `.dls`), guardada só nele.
- Cada nota é gerada inteira antes de tocar (`js/bank.js`) e tocada como um trecho de áudio. Sem reverberação nem coro. O volume é igualado por instrumento, medido no Dó central.
- A biblioteca é o [SpessaSynth](https://github.com/spessasus/spessasynth_core) (Apache-2.0), em `vendor/`, gerada por `tools/soundfont-lib.sh`.
- Alguns instrumentos da TimGM6mb não servem de guia: percussão, ruídos e alguns sinos não têm altura clara, e órgãos e harmônicos de guitarra soam uma ou duas oitavas fora.

## Detecção da nota
Algoritmo YIN, de 65 a 1100 Hz, cerca de 47 medidas por segundo. Os testes exigem erro menor que 0,1 semitom do Mi grave (E2) ao Fá agudo (F5), inclusive com o som sem graves típico de microfone de celular. O navegador é instruído a desligar cancelamento de eco, redução de ruído e ganho automático.

## Avaliação
- Só conta a **parte estável** da nota; o ataque e a passagem para a seguinte são ignorados.
- Vale a mediana do desvio na nota. Tolerância, em semitons: leve 0,6; normal 0,4; rigorosa 0,25.
- Cada nota fica `ok`, `baixo`, `alto` ou `mudo`. A porcentagem é ponderada pela duração.

## Atraso e sincronia
O instante de cada amostra vem do relógio de áudio. Descontam-se o atraso informado pelo aparelho e o ajuste manual. Depois do treino, `estimateDelay` procura o deslocamento que melhor encaixa a voz na música; nas gravações, isso vira o ajuste inicial de "Acertar o tempo". Voz que quase não muda de nota não dá para medir: usa-se a última medida do aparelho. Um atraso constante do próprio cantor é indistinguível do atraso do aparelho e também é corrigido.

## Treino sem fone
Sem fone, o microfone ouve o alto-falante. Se o app tocar a nota pedida, ele avalia a si mesmo: em teste simulado, com a pessoa calada, dava 100%. Por isso, com **"Estou sem fone"** ligado, nada com altura definida soa enquanto o app escuta.

- **Ouvir e repetir:** o app toca um trecho, cala, conta três e escuta. Abaixo de 60% de acerto, repete o trecho uma vez; vale a melhor tentativa. O trecho seguinte só toca quando a pessoa pede, e a tela mostra só as notas do trecho atual. Não gera gravação para o conjunto.
- **Cantar só com a batida:** nota inicial na contagem e depois só a batida. A música inteira na velocidade normal gera gravação.
- A batida durante o canto é um ruído curto, sem altura, que o detector ignora, junto de uma luz na linha do "agora". Em Ajustes, dá para deixar só a luz, para a batida não vazar na gravação.

## Lições
São 21, em cinco grupos. A primeira descobre a altura confortável da pessoa, base de todas as outras.

| Grupo | O que treina |
|---|---|
| **Primeiros passos** | achar a nota, subir e descer como sirene, imitar, escadinha |
| **Segurar a nota** | notas compridas e faixa cada vez mais estreita |
| **Degraus** | mudanças pequenas, escadas para cima e para baixo, escada menor, zigue-zague |
| **Saltos** | distâncias curtas e grandes, volta à nota inicial, acordes |
| **Só de ouvido** | nota e melodia sem ver a faixa, nota guardada na memória, melodias sorteadas |

Para criar outra, acrescente em `GROUPS` (`js/lesson.js`), onde as opções estão descritas. Os alvos vão de -5 a 7 semitons da nota da pessoa, com saltos de até 8.

Depois de uns 9 segundos tentando, o app toca um som que sai da nota da pessoa e desliza até o alvo.

## Formato da música
`app/songs/*.json`, gerado por script em `tools/`, ou criado pela importação e guardado no aparelho:

```json
{
  "format": 1, "id": "noite-feliz", "title": "Noite Feliz", "credit": "…",
  "bpm": 88, "beatsPerBar": 3,
  "gap": 2, "stanzas": [38, 76], "pulse": { "unit": 1, "phase": 0 },
  "phrases": [{ "from": 0, "to": 12 }],
  "voices": [{ "id": "soprano", "name": "Soprano", "hint": "…",
    "notes": [{ "beat": 0, "dur": 1.5, "midi": 65, "text": "Noi-" }] }]
}
```
`beat` e `dur` são em tempos. `stanzas` diz onde começa cada estrofe a partir da segunda, e `gap`, a pausa em tempos já incluída antes delas (`js/stanzas.js`); os dois são opcionais. Mudar a pausa muda o `id`, porque as gravações antigas deixam de encaixar. `shift`, opcional, diz quantos meios tons as notas estão acima (ou abaixo, se negativo) da partitura (`js/key.js`); como a pausa, muda o `id`. No texto, `-` no fim indica que a palavra continua, e `~` que a sílaba anterior segue em outra nota.

`pulse` é opcional: de quantos em quantos tempos cai a batida (1,5 em 6/8) e onde cai a primeira. Sem ele, vale 1 tempo; músicas em 6/8 importadas antes desta opção precisam ser importadas de novo para a batida ficar certa.

## Importação de MusicXML
Aceita `.musicxml`, `.xml` e `.mxl`. O arquivo do MuseScore (`.mscz`) tem de ser exportado antes.

- **Repetições** são desenroladas: casas, D.C., D.S., Fine e Coda. Cada passagem canta a sua estrofe.
- **Vozes:** uma pauta com duas vozes, em acordes ou separadas, vira duas. Nota única, sem pausa escrita na outra voz, é uníssono.
- **Letra:** a voz sem letra usa a que soa ao mesmo tempo.
- **Introdução** sem letra e instrumentos ficam de fora. Tenor ou baixo escrito uma oitava acima é abaixado, com aviso.
- **Trechos** de cerca de 12 tempos, cortados de preferência na pontuação e nas pausas.

Limites: uma só velocidade por música; "D.C." escrito só como texto não é seguido (o app avisa); com três vozes na mesma pauta, o regente precisa conferir os nomes.

Conferido em 22/12/2026 com 600 hinos que não podem ser distribuídos: todos foram lidos. Em 19 deles, comparados com o MIDI do MuseScore, a ordem das repetições foi a mesma e só 2 de cerca de 12 mil notas diferiram.

## Limites conhecidos
- **Fone** é necessário para cantar junto com as vozes; com fio funciona melhor. Sem ele, há os dois modos de [treino sem fone](#treino-sem-fone). Com Bluetooth, o celular pode cair para o "modo chamada".
- O app para quando sai do primeiro plano.
- Limpar os dados do navegador apaga gravações, progresso e a entrada no grupo.
- O link publicado é público; só foi pedido aos buscadores que não o mostrem.
