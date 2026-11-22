# Revisão da criação de cronogramas

Data: 24/10/2026.

## Como a criação funciona

O gerador reserva 30 minutos depois de acordar e uma hora antes de dormir. Escolhe a janela da manhã, tarde ou noite, desconta os compromissos e uma margem de 15 minutos ao redor de cada atividade fixa e preenche os horários restantes com sessões e pausas. Quando o período preferido tem menos de 90 minutos, a regra existente considera a disponibilidade completa do dia.

A duração de estudo continua limitada a 50 minutos ou ao máximo menor escolhido pelo usuário. A pausa pode ser de 5 ou 15 minutos. A prioridade altera a frequência das matérias, sem alterar a duração das sessões. No modo “menos matérias por dia”, há um limite de matérias distintas por dia, que pode obrigar a repetir uma matéria no mesmo dia. A distribuição precisa também garantir que todas as matérias apareçam na semana.

O gerador tenta preencher os horários livres dessa janela. Não há uma meta semanal de horas nem um limite total de horas por dia: uma disponibilidade extensa pode produzir uma carga de estudo alta. O campo de tempo máximo sem pausa é um teto, não a duração obrigatória de cada sessão. Essas regras foram mantidas; alterá-las exige definir o comportamento desejado para a carga de estudo.

O modelo continua usando horários de uma mesma data: dormir antes de acordar, incluindo uma rotina que atravessa a meia-noite, recebe uma mensagem de validação. Essa limitação agora é informada antes de finalizar o formulário.

## Problemas encontrados e corrigidos

- Uma atividade fixa posterior à janela de estudo podia ampliar o cronograma para além do período escolhido. Os intervalos agora são recortados e atividades sem interseção não ampliam a janela.
- No modo com menos matérias, dias com capacidades diferentes podiam fazer uma matéria de prioridade baixa aparecer mais que uma de prioridade alta. A atribuição das cargas semanais agora respeita a ordenação das prioridades, preservando cobertura e limite diário.
- No modo com várias matérias, uma matéria ausente no dia anterior podia monopolizar o dia seguinte. A alternância entre sessões agora vem antes dessa preferência, mantendo as cotas de prioridade. A rotação diária também deixou de usar um deslocamento que sempre resultava em zero.
- A revisão usava um período diferente do selecionado e podia omitir matérias silenciosamente. Agora respeita o período e informa quando não cabe a revisão completa.
- A ordem dos dias clicados alterava o resultado, e dias repetidos podiam produzir problemas. O gerador normaliza a semana e não modifica a configuração recebida.
- Horários inválidos, atividades sobrepostas e falta de matérias só eram percebidos tarde. O formulário valida a etapa correspondente e mostra o motivo do bloqueio.
- Matérias eram persistidas antes de testar a viabilidade do cronograma. A geração agora ocorre antes dessas escritas.
- Uma nova tentativa após falha parcial podia recriar matérias já salvas. O formulário mantém os identificadores recebidos e reaproveita matérias existentes.
- Alterar os dias disponíveis apagava dias dos compromissos fixos. As atividades agora são preservadas.
- Atividades em dias sem estudo podiam ficar invisíveis na grade ou impossíveis de editar. Os dias de compromissos são independentes dos dias de estudo e aparecem na grade quando possuem sessões.
- Reabrir um cronograma com diferenças de maiúsculas ou espaços no nome de uma matéria podia recriá-la. A edição reutiliza a matéria cadastrada, mantendo identificador, prioridade e cor.
- Uma matéria digitada sem clicar em “Adicionar” podia ser descartada ao avançar. O formulário agora pede que o usuário a adicione antes de continuar.
- Os controles de preferências podiam mudar enquanto uma gravação já estava em andamento. O formulário fica bloqueado até a conclusão e volta a permitir alterações se a gravação falhar.
- A gravação excluía o cronograma anterior antes de salvar o novo. A proteção inicial usava transação no Drizzle e publicação de rascunhos no Supabase REST. Em 31/10/2026, esse fluxo REST foi substituído por uma função transacional com trava por usuário, garantindo também a remoção dos registros anteriores. Veja [a auditoria da substituição](cronograma-substituicao.md).
- Requisições inválidas e falhas da API de matérias podiam resultar em sucesso falso ou lista vazia. Agora retornam erros, e exclusões verificam o usuário autenticado.
- A tela podia tratar falha de leitura como ausência de cronograma. Agora mostra erro, oferece nova tentativa e bloqueia a criação enquanto os dados não forem carregados.
- A API de leitura podia retornar ausência de cronograma sem banco configurado ou com uma resposta inválida. Agora diferencia lista vazia de indisponibilidade, valida o vínculo do usuário e das sessões, e rejeita respostas malformadas. O período também precisa ser uma string válida, sem aceitar um array convertido implicitamente.

## Validação

Comando repetível: `npm test`.

Resultado: **2.259 testes aprovados, nenhum erro**:

- 1.920 cenários combinando 1 a 10 matérias, períodos, duração, pausas, dias, compromissos, modo de distribuição e revisões. Verificam horários, conflitos, pausas, cobertura, limite diário, determinismo e compatibilidade com a API.
- 48 testes específicos do gerador, incluindo varreduras de 660 configurações de prioridades e 432 configurações de alternância. Cenários inviáveis são separados dos cronogramas efetivamente gerados.
- 162 testes de validação e persistência, incluindo 216 combinações do gerador aceitas pela API e falhas de inserção, publicação, exclusão e leitura.
- 44 testes de formulário e do componente de criação, incluindo novas tentativas, edição e bloqueio durante a gravação.
- 85 testes da API de matérias nos dois caminhos de persistência.

Auditoria adicional de prioridades: **5.280 configurações analisadas**, das quais **4.202 geraram cronogramas sem inversões de prioridade** e **1.078 foram recusadas por falta de capacidade**. As recusas não foram contabilizadas como cronogramas gerados ou aprovados.

No navegador foram verificados horários inválidos, ausência de matérias, falha de gravação seguida de nova tentativa, insuficiência de capacidade sem criar matérias e recuperação de falha de leitura. Também foram exercitados a edição e a exibição de compromisso em dia sem estudo, o bloqueio de matéria digitada não adicionada e os controles durante uma gravação lenta. Na tentativa após falha, as duas matérias já criadas foram reutilizadas, sem novos cadastros. O formulário foi conferido em tela de celular. Não ocorreram erros não tratados nesses testes.

TypeScript, ESLint dos arquivos envolvidos e verificação de espaços do diff passaram. Conflitos entre compromissos e os limites das sessões são cobertos pelos testes automatizados.

Os testes de banco usam dependências simuladas. Nenhum dado real de usuário foi criado, alterado ou excluído para esses testes. As garantias de transação e publicação foram exercitadas com falhas controladas; o documento não afirma que houve teste de integração em banco de produção.
