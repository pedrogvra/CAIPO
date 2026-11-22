self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));

const destinos = {
  foco: '/pomodoro',
  cronograma: '/cronograma',
  prioridade: '/cronograma',
  convite_rotina: '/frequencia?acompanhamento=rotina',
  convite_diario: '/frequencia?acompanhamento=diario',
  convite_semanal: '/frequencia?acompanhamento=semanal',
  convite_semanal_atrasado: '/frequencia?acompanhamento=semanal',
};

self.addEventListener('push', (event) => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!Object.hasOwn(destinos, data?.tipo)) return;
  const foco = data.tipo === 'foco';
  const convite = data.tipo.startsWith('convite_');
  const titulo = typeof data.titulo === 'string' && data.titulo
    ? data.titulo : foco ? 'Pomodoro concluído' : 'Seu estudo está chegando';
  const icone = typeof data.icone === 'string' && /^\/notificacoes\/caipo-[a-z]+\.png$/.test(data.icone)
    ? data.icone : '/apple-touch-icon.png';
  const mensagem = typeof data.mensagem === 'string' && data.mensagem
    ? data.mensagem : foco ? 'Seu tempo de foco terminou. Hora de fazer uma pausa.' : 'Confira a próxima sessão no cronograma.';
  event.waitUntil(self.registration.showNotification(titulo, {
    body: mensagem,
    tag: data.tag,
    icon: icone,
    data: { tipo: data.tipo },
    ...(convite ? { actions: [{ action: 'responder', title: 'Responder' }, { action: 'agora-nao', title: 'Agora não' }] } : {}),
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.notification.tag === 'caipo-teste' || event.action === 'agora-nao') return;
  const tipo = event.notification.data?.tipo;
  const path = Object.hasOwn(destinos, tipo) ? destinos[tipo]
    : event.notification.data?.destino === '/pomodoro' ? '/pomodoro' : '/cronograma';
  const destino = new URL(path, self.location.origin).href;
  event.waitUntil((async () => {
    const telas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = telas.find((tela) => tela.url === destino);
    if (aberta) return aberta.focus();
    return self.clients.openWindow(destino);
  })());
});
