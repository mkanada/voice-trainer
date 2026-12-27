# Decisões

Registradas em 21/12/2026, na conversa que deu origem ao projeto.

| Decisão | Motivo |
|---|---|
| **PWA**, sem app nas lojas | Desenvolver e publicar para iPhone é caro |
| Testes iniciais **só no Android**, com tecnologia que também exista no Safari | Não há iPhone disponível no dia a dia; amigos podem testar |
| **Ninguém lê música** | É a realidade dos cantores do grupo |
| Lado do **regente fica para depois** | Só poucas pessoas usam; ainda não há MIDIs prontos |
| **Formato próprio de música** no app; MIDI é só uma forma de criá-lo | O lado do regente pode mudar sem mexer no do cantor |
| "Noite Feliz" como música de teste | Melodia em domínio público; harmonia simples escrita para o teste |
| Hospedagem na **Cloudflare**, só arquivos estáticos | Microfone exige HTTPS; o plano grátis basta |
| Por padrão toca **só a voz escolhida**; as outras são opção | No primeiro teste, ouvir todas confundiu |
| Contagem inicial **percussiva** (bloco de madeira) | O som anterior, igual ao das vozes, incomodava |
| A nota inicial soa uma vez, suave, antes de cantar | Sem ela o cantor não sabe em que tom entrar |
| Nas lições, o app **toca e depois escuta** | Dispensa o fone para quem está começando |
| Oitava diferente é aceita (ajustável) | Permite cantar a linha de outra voz; tolera engano de oitava na medição |
| Gravações de teste **sem compressão** | Nenhum formato interfere no teste de sincronia |
| **Cloudflare R2** para a central, ativado sem esperar o teste individual | 10 GB grátis e sem cobrança por download |
| **Todos do grupo ouvem a gravação individual**; abaixo de 80% de acerto, o cantor escolhe se envia ou não (22/12/2026) | Decisão do Maurício |
| Central começa por **quarteto** (25/12/2026) | Caminho mais curto para testar; o coral vem depois |
| Envio sempre com um toque em "Enviar", mesmo acima de 80% de acerto | A voz só sai do aparelho quando a pessoa pede |
| Compressão própria (**ADPCM**) no envio, em vez de Opus ou MP3 | Igual em todos os navegadores e sem atraso acrescentado; ocupa cerca de 1,4 MB por minuto |
| **Pausa entre estrofes** ajustável, 2 tempos nas músicas novas; vale para a música, não para cada cantor (25/12/2026) | Sem ela ficava corrido; igual para todos, senão as gravações do grupo não encaixam |
| **Treino sem fone** com "Ouvir e repetir" e "Cantar só com a batida" (26/12/2026) | O app não consegue separar a voz da pessoa do que ele mesmo toca; nesses modos não há o que confundir |
| **Cancelamento de eco fica para depois** (26/12/2026) | Permitiria cantar junto sem fone, mas é feito para fala e só dá para julgar em celular real |
| Em "Ouvir e repetir", **nada do próximo trecho** toca ou aparece antes de a pessoa pedir (26/12/2026) | No teste do Maurício, seguir sozinho confundia |
| A música **escolhida pelo regente fica disponível para todo o grupo**, sem outro passo (26/12/2026) | Pedido do Maurício |
| **Timbre** das notas escolhido por cada pessoa (26/12/2026) | O que se ouve melhor depende do aparelho |
| Além dos sons imitados pelo app, **todos os instrumentos da soundfont TimGM6mb** (a mesma dos outros apps zywny), e a pessoa pode usar **uma soundfont do aparelho** (26/12/2026) | Pedido do Maurício. Os kits de bateria ficam de fora, porque não tocam notas |
| Um **volume geral**, com limitador, no treino, no conjunto e nas lições (26/12/2026) | O som ficava baixo no celular do Maurício |
| Tom: até **12 meios tons** para cada lado (26/12/2026) | 6 era pouco |

## Alternativas de armazenamento avaliadas
Estimativa: cerca de 3 MB por pessoa em uma música de 4 minutos, a 96 kbps. Valores consultados em 21/12/2026.

| Opção | Grátis | Observação |
|---|---|---|
| **Cloudflare R2** (escolhida) | 10 GB | Feito para arquivos; exige assinatura. Excedente: US$ 0,0185 por GB ao mês para quem assinar a partir de 01/01/2027 |
| Cloudflare KV | 1 GB | Não é o ideal para áudio |
| Supabase | 1 GB | Tem login pronto; o projeto grátis pausa após 1 semana sem uso |
| Google Drive ou WhatsApp | varia | Sincronizar seria manual |

Fontes: [R2](https://developers.cloudflare.com/r2/pricing/), [KV](https://developers.cloudflare.com/kv/platform/limits/), [Supabase](https://supabase.com/pricing).

## Formatos de áudio para o envio
| Formato | Android (Chrome) | iPhone (Safari) | Observação |
|---|---|---|---|
| Opus | nativo | 18.4 ou mais novo | preferido |
| AAC | depende do aparelho | nativo | há relato de MP4 corrompido no iOS 26 ([bug 299164](https://bugs.webkit.org/show_bug.cgi?id=299164)) |
| MP3 | só com biblioteca | só com biblioteca | reserva universal |

A primeira versão usa ADPCM (veja acima). Se o tamanho pesar, a proposta é Opus, com MP3 de reserva. Falta confirmar em aparelhos reais (Ajustes → Teste do aparelho mostra o que cada um suporta).

## Em aberto
- Como o grupo recebe as músicas hoje (papel, PDF, áudio).
- Se o app deve avaliar também entrada e duração das notas.
