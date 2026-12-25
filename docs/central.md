# Central de gravações (planejada, não construída)

Permite que cada integrante mande a sua voz e ouça o conjunto com a voz dos outros.

## Situação
- Etapa 1, **gravações só no aparelho**: pronta e publicada. Falta o teste com voz humana.
- Etapa 2, **central**: aguarda a ativação do R2 no painel da Cloudflare, que só o dono da conta pode fazer.

## Uso previsto
1. O regente cria o grupo e manda um **link de convite**. O cantor informa nome e voz, sem senha.
2. Ele canta e ouve a própria gravação. Se o acerto ficar abaixo de 80%, escolhe se envia ou não.
3. Todos do grupo podem ouvir a gravação de cada um. Em "Ouvir o conjunto", cada pessoa tem o seu volume e pode ficar sem som. O som do app completa as vozes que faltam.

## Construção prevista
- **R2** privado para os áudios e **D1** (banco de dados) para grupos, integrantes e registro das gravações.
- Envio e leitura só com o convite do grupo; limite de tamanho por gravação.
- Cada um apaga a própria gravação; o regente pode apagar qualquer uma.
- A mistura continua no aparelho, com o ajuste de tempo de cada gravação.

## Cuidados
- **Sincronia:** cada celular atrasa de um jeito, e 50 ms já soam desencontrados. No teste simulado o erro ficou em até 10 ms; aparelhos reais podem variar mais.
- **Privacidade:** a voz passa a sair do aparelho. Se houver menores no grupo, combinar com os responsáveis.
- Uma gravação por voz não basta: num coral, várias pessoas cantam a mesma voz.
