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

Proposta: Opus, com MP3 de reserva. Falta confirmar em aparelhos reais (Ajustes → Teste do aparelho mostra o que cada um suporta).

## Em aberto
- **Quem ouve a gravação individual?** Sugestão: só o regente ouve cada um, e os demais ouvem o conjunto, porque quem está inseguro grava com menos vergonha. **Aguarda decisão.**
- Como o grupo recebe as músicas hoje (papel, PDF, áudio).
- Se o app deve avaliar também entrada e duração das notas.
