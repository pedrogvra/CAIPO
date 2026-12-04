# Notificações do Caipo

Em **Configurações → Notificações**, selecione **Ativar neste dispositivo** e conceda a permissão do navegador. A ativação vale para o navegador ou app onde foi feita. No iPhone e no iPad, instale o Caipo pela Tela de Início antes de ativar.

O aviso do Pomodoro é agendado quando um foco começa ou é retomado. Pausar ou encerrar o foco antes da hora cancela o aviso. O lembrete do cronograma usa o fuso horário atual do dispositivo e consulta os horários atuais, inclusive os reagendados. Cada sessão de estudo ou revisão gera um aviso próprio, enviado até 10 minutos antes. Os avisos de foco informam que o temporizador chegou ao fim. O registro da sessão continua seguindo o fluxo do Pomodoro.

Cada dispositivo pode receber até um aviso de foco por dia, além dos lembretes individuais das sessões. Os convites e avisos de planejamento diários têm recibos separados dos lembretes das sessões. Entre 18h e 19h locais, o Caipo pode usar o aviso de planejamento para destacar uma matéria de prioridade Alta, Muito alta ou Máxima com zero ou uma sessão de estudo no plano semanal. Esse aviso aparece no máximo uma vez por semana. Se o aviso de planejamento do dia já tiver sido usado, a avaliação pode continuar no dia seguinte.

O convite Antes de estudar pode acompanhar o lembrete da próxima sessão, sem bloquear avisos de outras sessões. O Registro diário pode aparecer depois de um Pomodoro concluído, e a Revisão semanal pode aparecer uma vez por semana quando houver estudo registrado no período. Toque no aviso para abrir o questionário em Frequência.

O Supabase Cron chama a Edge Function `caipo-push` uma vez por minuto. A função gera as chaves Web Push do projeto uma única vez, usando o armazenamento privado no banco. As inscrições e os recibos de envio ficam vinculados ao dispositivo. Os recibos antigos são limpos diariamente.

Para uma nova instalação, aplique as migrações de notificações, publique `supabase/functions/caipo-push` com a autenticação interna do cron e configure o endereço dessa função no agendamento. Em produção, o site precisa estar disponível por HTTPS.
