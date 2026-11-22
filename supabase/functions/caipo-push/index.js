import webPush from 'npm:web-push@3.6.7';
import variacoes from './variacoes.json' with { type: 'json' };

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serverKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

async function rpc(name, body) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: serverKey, Authorization: `Bearer ${serverKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Falha no RPC ${name} (${response.status})`);
  return response.status === 204 ? null : response.json();
}

async function entregar(aviso, chaves) {
  const { endpoint, auth, p256dh, evento, tipo, mensagem } = aviso;
  let hash = 0;
  for (const caractere of evento) hash = Math.imul(hash, 31) + caractere.charCodeAt(0);
  const opcoes = variacoes[tipo];
  if (!opcoes?.length) return false;
  const { titulo, mensagem: texto, icone } = opcoes[(hash >>> 0) % opcoes.length];
  const descricao = texto.replace(/\{(?:sessao|prioridade)\}/g, () => mensagem);
  const payload = {
    tipo, titulo, icone, tag: evento,
    mensagem: tipo === 'convite_rotina' ? `${descricao} ${mensagem}` : descricao,
  };
  try {
    await webPush.sendNotification({ endpoint, keys: { auth, p256dh } }, JSON.stringify(payload), {
      TTL: 300,
      timeout: 5000,
      vapidDetails: {
        subject: 'https://caipo-study.vercel.app/',
        publicKey: chaves.publicKey,
        privateKey: chaves.privateKey,
      },
    });
  } catch (error) {
    if (error?.statusCode === 404 || error?.statusCode === 410) {
      await rpc('caipo_push_confirmar', { p_endpoint: endpoint, p_evento: evento, p_expirado: true });
    }
    return false;
  }
  await rpc('caipo_push_confirmar', { p_endpoint: endpoint, p_evento: evento, p_expirado: false });
  return true;
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const segredo = request.headers.get('x-caipo-cron');
  if (!segredo || !/^[0-9a-f-]{72}$/.test(segredo)) return new Response(null, { status: 401 });

  try {
    let chaves = await rpc('caipo_push_config', { p_segredo: segredo });
    if (!chaves) return new Response(null, { status: 401 });
    if (!chaves.publicKey) {
      const novas = webPush.generateVAPIDKeys();
      await rpc('caipo_push_guardar_chaves', { p_publica: novas.publicKey, p_privada: novas.privateKey });
      chaves = await rpc('caipo_push_config', { p_segredo: segredo });
      if (!chaves?.publicKey || !chaves?.privateKey) throw new Error('Chaves de notificação indisponíveis.');
    }
    const pendentes = await rpc('caipo_push_pendentes', {});
    let entregues = 0;
    for (let inicio = 0; inicio < pendentes.length; inicio += 20) {
      const grupo = await Promise.allSettled(pendentes.slice(inicio, inicio + 20).map(aviso => entregar(aviso, chaves)));
      entregues += grupo.filter(resultado => resultado.status === 'fulfilled' && resultado.value).length;
    }
    return Response.json({ processados: pendentes.length, entregues });
  } catch {
    console.error('O processamento de notificações está indisponível.');
    return new Response(null, { status: 503 });
  }
});
