const API = '/api/notificacoes/push';
const INSCRICAO = 'caipo-push-conta';

export function pushDisponivel() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
}

export async function pushAtivo(usuario: string) {
  if (!pushDisponivel() || Notification.permission !== 'granted' || localStorage.getItem(INSCRICAO) !== usuario) return false;
  return Boolean(await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription());
}

async function leituraDaInscricao() {
  return pushDisponivel() ? (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() : null;
}

export async function ativarPush(usuario: string) {
  // Permission must be requested from the click handler, including on iOS.
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Permita as notificações nas configurações do navegador.');
  }
  const response = await fetch(API, { cache: 'no-store' });
  const dados = await response.json().catch(() => null);
  if (!response.ok || typeof dados?.chave !== 'string') {
    throw new Error(dados?.error || 'Os avisos estão temporariamente indisponíveis.');
  }

  await navigator.serviceWorker.register('/sw-caipo.js', { scope: '/' });
  const registration = await navigator.serviceWorker.ready;
  let inscricao = await registration.pushManager.getSubscription();
  if (!inscricao) {
    const chave = Uint8Array.from(atob(dados.chave.replace(/-/g, '+').replace(/_/g, '/')), caractere => caractere.charCodeAt(0));
    inscricao = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  }
  const { endpoint, keys } = inscricao.toJSON();
  const salvo = await fetch(API, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint, ...keys, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo' }),
  });
  if (!salvo.ok) {
    const falha = await salvo.json().catch(() => null);
    await inscricao.unsubscribe().catch(() => false);
    throw new Error(typeof falha?.error === 'string' ? falha.error : 'Não foi possível ativar os avisos neste dispositivo.');
  }
  localStorage.setItem(INSCRICAO, usuario);
}

export async function desativarPush(usuario: string) {
  if (!pushDisponivel() || localStorage.getItem(INSCRICAO) !== usuario) return;
  localStorage.removeItem(INSCRICAO);
  const inscricao = await leituraDaInscricao();
  if (!inscricao) return;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2000);
  try {
    await Promise.allSettled([
      inscricao.unsubscribe(),
      fetch(API, {
        method: 'DELETE', keepalive: true, signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: inscricao.endpoint }),
      }),
    ]);
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function sincronizarFusoPush(usuario: string) {
  if (!pushDisponivel() || localStorage.getItem(INSCRICAO) !== usuario) return;
  const inscricao = await leituraDaInscricao();
  if (!inscricao) return;
  const resposta = await fetch(API, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: inscricao.endpoint,
      fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo',
    }),
  });
  if (!resposta.ok) throw new Error('Não foi possível atualizar o fuso dos avisos.');
}

export async function programarAvisoFoco(usuario: string, focoEm: number | null, revisao: number) {
  if (!pushDisponivel() || localStorage.getItem(INSCRICAO) !== usuario) return;
  const inscricao = await leituraDaInscricao();
  if (!inscricao) return;
  const resposta = await fetch(API, {
    method: 'PATCH', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: inscricao.endpoint, focoEm, revisao }),
  });
  if (!resposta.ok) throw new Error('Não foi possível programar o aviso.');
}
