'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PainelDialogo from '@/components/conta/PainelDialogo';
import { BlocoSkeleton, SkeletonConteudo } from '@/components/layout/Carregamento';
import controles from '@/components/conta/PainelDialogo.module.css';
import { useDataLocal } from '@/hooks/useDataLocal';
import { dataLocalIso } from '@/lib/cronograma-acompanhamento';
import { atualizarDiaConvites, escolherConvite, INTERVALO_CONVITES, lerConvites, novoEstadoConvites, registrarConvite, salvarConvites, textoConvite } from '@/lib/caipo-convites';
import type { EstadoConvites, MotivoConvite } from '@/lib/caipo-convites';
import type { PainelAcompanhamento, RegistroAcompanhamento, RespostasAcompanhamento, TipoAcompanhamento } from '@/types/acompanhamento-caipo';
import styles from './AcompanhamentoCaipo.module.css';

const TIPOS: TipoAcompanhamento[] = ['rotina', 'diario', 'semanal'];
const TITULOS = { rotina: 'Antes de estudar', diario: 'Registro diário', semanal: 'Revisão semanal' };
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const registroValido = (value: unknown, usuarioId: string): value is RegistroAcompanhamento => {
  if (!value || typeof value !== 'object') return false;
  const r = value as RegistroAcompanhamento;
  return typeof r.id === 'string' && r.usuario_id === usuarioId && TIPOS.includes(r.tipo) && typeof r.periodo === 'string'
    && typeof r.resumo === 'string' && Array.isArray(r.sugestoes) && r.sugestoes.every(s => typeof s.id === 'string' && typeof s.titulo === 'string' && typeof s.motivo === 'string' && typeof s.descricao === 'string')
    && !!r.decisoes && typeof r.decisoes === 'object';
};
function painelValido(value: unknown, usuarioId: string): value is PainelAcompanhamento {
  if (!value || typeof value !== 'object') return false;
  const p = value as PainelAcompanhamento;
  return typeof p.hoje === 'string' && typeof p.semana === 'string' && (p.concluiuPomodoroHoje === undefined || typeof p.concluiuPomodoroHoje === 'boolean')
    && !!p.semanal && typeof p.semanal.disponivel === 'boolean' && typeof p.semanal.atrasado === 'boolean'
    && typeof p.semanal.inicio === 'string' && typeof p.semanal.fim === 'string' && !!p.perguntas && !!p.registros && TIPOS.every(tipo => Array.isArray(p.perguntas[tipo])
    && p.perguntas[tipo].length > 0 && p.perguntas[tipo].every(q => typeof q.id === 'string' && typeof q.texto === 'string' && Array.isArray(q.opcoes) && q.opcoes.length > 0 && q.opcoes.every(o => typeof o.id === 'string' && typeof o.texto === 'string'))
    && (!p.registros[tipo] || registroValido(p.registros[tipo], usuarioId)));
}

interface ContextoPainel { usuarioId: string | null; painel: PainelAcompanhamento | null; carregando: boolean; erro: string; abrir: (tipo: TipoAcompanhamento) => void }
const Contexto = createContext<ContextoPainel | null>(null);
export const useAcompanhamentoCaipo = () => useContext(Contexto);
const armazenamento = () => { try { return window.localStorage; } catch { return null; } };
const bloqueadoPorDialogo = () => !!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]');

/** One controller and one modal for all authenticated pages. */
export function AcompanhamentoCaipoProvider({ children }: { children: ReactNode }) {
  const { usuario, loading, questionarioStatus } = useAuth();
  const pathname = usePathname();
  const permitido = /^\/(dashboard|cronograma|pomodoro|frequencia|flashcards|configuracoes)(\/|$)/.test(pathname);
  return <SessaoAcompanhamento key={usuario?.id ?? 'sem-conta'} usuarioId={usuario?.id ?? null}
    ativo={!loading && !!usuario && questionarioStatus === 'concluido' && permitido}>{children}</SessaoAcompanhamento>;
}

function SessaoAcompanhamento({ usuarioId, ativo, children }: { usuarioId: string | null; ativo: boolean; children: ReactNode }) {
  const dataLocal = useDataLocal(), dia = dataLocal ? dataLocalIso(dataLocal) : null;
  const perguntaTitulo = useRef<HTMLHeadingElement>(null);
  const geracao = useRef(0), ocupado = useRef(false), controller = useRef<AbortController | null>(null);
  const ultimaData=useRef<string|null>(null);
  const [painel, setPainel] = useState<PainelAcompanhamento | null>(null);
  const [carregando, setCarregando] = useState(true), [erro, setErro] = useState('');
  const [tipo, setTipo] = useState<TipoAcompanhamento | null>(null), [passo, setPasso] = useState(0);
  const [respostas, setRespostas] = useState<RespostasAcompanhamento>({});
  const [enviando, setEnviando] = useState(false), [erroModal, setErroModal] = useState(''), [confirmacao, setConfirmacao] = useState('');
  const [convite, setConvite] = useState<TipoAcompanhamento | null>(null);
  const [gatilho, setGatilho] = useState<{ motivo: MotivoConvite; id: number } | null>(null);
  const [focoAtivo, setFocoAtivo] = useState(false);
  const preferencias = useRef<EstadoConvites | null>(null), diaEntrada = useRef<string | null>(null);
  const cancelarPedidos=useCallback(()=>{controller.current?.abort();geracao.current++;},[]);

  const carregar = useCallback(async () => {
    if (ocupado.current || !ativo || !usuarioId) return;
    controller.current?.abort();
    const pedido = new AbortController();controller.current = pedido;
    const versao = ++geracao.current;
    setCarregando(true);setErro('');
    try {
      const response = await fetch(`/api/caipo/acompanhamento?time_zone=${encodeURIComponent(fuso())}`, { cache: 'no-store', signal: pedido.signal });
      const data: unknown = await response.json();
      if (!response.ok || !painelValido(data, usuarioId)) throw new Error('Não foi possível carregar os acompanhamentos.');
      if (!pedido.signal.aborted && versao === geracao.current) {
        if(ultimaData.current&&ultimaData.current!==data.hoje){setRespostas({});setPasso(0);setConfirmacao('');setErroModal('Um novo dia começou. Considere seu planejamento de hoje ao responder.');setTipo(atual => atual === 'semanal' && !data.semanal.disponivel ? null : atual);}
        setConvite(atual => atual && (data.registros[atual]
          || (atual === 'diario' && data.concluiuPomodoroHoje !== true)
          || (atual === 'semanal' && !data.semanal.disponivel)) ? null : atual);
        ultimaData.current=data.hoje;setPainel(data);
      }
    } catch {
      if (!pedido.signal.aborted && versao === geracao.current) setErro('Não foi possível carregar seus questionários. Tente novamente.');
    } finally { if (!pedido.signal.aborted && versao === geracao.current) setCarregando(false); }
  }, [usuarioId, ativo]);

  useEffect(() => {
    if (!dia || !ativo) return;
    let cancelado=false;
    void Promise.resolve().then(() => {if(cancelado)return;ocupado.current=false;setEnviando(false);void carregar();});
    const voltar = () => { if (document.visibilityState === 'visible') void carregar(); };
    window.addEventListener('focus', voltar);
    return () => { cancelado=true;window.removeEventListener('focus', voltar);cancelarPedidos(); };
  }, [carregar, dia, ativo,cancelarPedidos]);
  useEffect(() => {
    if (ativo) return;
    let cancelado = false;
    void Promise.resolve().then(() => { if (!cancelado) { setTipo(null);setConvite(null);setGatilho(null); } });
    return () => { cancelado = true; };
  }, [ativo]);
  useEffect(() => {
    perguntaTitulo.current?.focus({ preventScroll: true });
  }, [tipo, passo, painel, ativo, carregando]);

  useEffect(() => {
    if (!ativo || !dia || !usuarioId) return;
    let cancelado = false;
    const preparar = () => {
      if (cancelado) return;
      setFocoAtivo(document.body.dataset.caipoFocoAtivo === 'true');
      if (diaEntrada.current !== dia) {
        diaEntrada.current = dia;
        const lido = lerConvites(usuarioId, dia, armazenamento());
        const memoria = preferencias.current ? atualizarDiaConvites(preferencias.current, dia) : novoEstadoConvites(usuarioId, dia);
        preferencias.current = lido.ultimoEm >= memoria.ultimoEm ? lido : memoria;
        setConvite(null);setGatilho({ motivo: 'entrada', id: Date.now() });
      }
    };
    void Promise.resolve().then(preparar);
    const aoRegistrarFoco = (evento: Event) => {
      const detail = (evento as CustomEvent<{ usuarioId?: string }>).detail;
      if (detail?.usuarioId !== usuarioId) return;
      setConvite(null);setGatilho({ motivo: 'foco', id: Date.now() });
      void carregar();
    };
    const estadoFoco = (evento: Event) => {
      const detail = (evento as CustomEvent<{ usuarioId?: string | null; ativo?: boolean }>).detail;
      if (detail?.usuarioId !== usuarioId || typeof detail.ativo !== 'boolean') return;
      setFocoAtivo(detail.ativo);
      if (detail.ativo) setConvite(null);
    };
    const outraAba = () => {
      const lido = lerConvites(usuarioId, dia, armazenamento());
      if (lido.ultimoEm > (preferencias.current?.ultimoEm ?? 0)) {
        preferencias.current = lido;setConvite(null);
      }
    };
    window.addEventListener('caipo:foco-registrado', aoRegistrarFoco);
    window.addEventListener('caipo:foco-estado', estadoFoco);
    window.addEventListener('storage', outraAba);
    return () => {
      cancelado = true;
      window.removeEventListener('caipo:foco-registrado', aoRegistrarFoco);
      window.removeEventListener('caipo:foco-estado', estadoFoco);
      window.removeEventListener('storage', outraAba);
    };
  }, [ativo, dia, usuarioId, carregar]);

  useEffect(() => {
    if (!ativo || !dia) return;
    const agora = new Date(), fimDia = new Date(agora);
    fimDia.setHours(18, 0, 0, 0);
    if (fimDia.getTime() <= agora.getTime()) return;
    const timer = window.setTimeout(() => setGatilho({ motivo: 'fim_dia', id: Date.now() }), fimDia.getTime() - agora.getTime());
    return () => window.clearTimeout(timer);
  }, [ativo, dia]);

  useEffect(() => {
    if (!ativo || !usuarioId || !painel || !dia || painel.hoje !== dia || !gatilho || tipo || focoAtivo || carregando || erro) return;
    let timer: number | undefined;
    let cancelado = false;
    const avaliar = () => {
      if (cancelado) return;
      if (document.visibilityState !== 'visible' || document.body.dataset.caipoFocoAtivo === 'true' || bloqueadoPorDialogo()) return;
      const agora = Date.now();
      const lido = lerConvites(usuarioId, dia, armazenamento(), agora);
      const memoria = preferencias.current ? atualizarDiaConvites(preferencias.current, dia) : novoEstadoConvites(usuarioId, dia);
      const estado = lido.ultimoEm > memoria.ultimoEm ? lido : memoria;
      const restante = Math.max(gatilho.id + 8000 - agora, estado.ultimoEm ? estado.ultimoEm + INTERVALO_CONVITES - agora : 0);
      if (restante > 0) { window.clearTimeout(timer);timer = window.setTimeout(avaliar, restante + 1);return; }
      const proximo = escolherConvite(painel, estado, gatilho.motivo, new Date().getHours(), agora);
      if (proximo) {
        const atualizado = registrarConvite(estado, proximo, agora, painel.semana);
        preferencias.current = atualizado;salvarConvites(atualizado, armazenamento());
        setConvite(proximo);
      }
      setGatilho(null);
    };
    timer = window.setTimeout(avaliar, Math.max(0, gatilho.id + 8000 - Date.now()));
    const observar = new MutationObserver(() => { window.clearTimeout(timer);timer = window.setTimeout(avaliar, 100); });
    observar.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-modal', 'data-caipo-foco-ativo'] });
    window.addEventListener('focus', avaliar);
    document.addEventListener('visibilitychange', avaliar);
    return () => { cancelado = true;window.clearTimeout(timer);observar.disconnect();window.removeEventListener('focus', avaliar);document.removeEventListener('visibilitychange', avaliar); };
  }, [ativo, usuarioId, painel, dia, gatilho, tipo, focoAtivo, carregando, erro]);

  const abrir = useCallback((value: TipoAcompanhamento) => {
    if (!ativo || !painel || value === 'semanal' && !painel.semanal.disponivel && !painel.registros.semanal) return;
    setConvite(null);setGatilho(null);
    setTipo(value);setPasso(0);setRespostas({});setErroModal('');setConfirmacao('');
    void carregar();
  }, [ativo, painel, carregar]);
  useEffect(() => {
    if (!ativo || !usuarioId || !painel || painel.hoje !== dia || carregando || erro || tipo || focoAtivo) return;
    const url = new URL(window.location.href);
    const pedido = url.searchParams.get('acompanhamento');
    const solicitado = TIPOS.find(item => item === pedido);
    if (url.pathname !== '/frequencia' || !solicitado) return;
    if (solicitado === 'diario' && painel.concluiuPomodoroHoje !== true && !painel.registros.diario) return;
    if (solicitado === 'semanal' && !painel.semanal.disponivel && !painel.registros.semanal) return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete('acompanhamento');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      const storage = armazenamento();
      const atual = lerConvites(usuarioId, dia, storage);
      const estado = preferencias.current && preferencias.current.ultimoEm > atual.ultimoEm
        ? atualizarDiaConvites(preferencias.current, dia) : atual;
      const exibido = registrarConvite(estado, solicitado, Date.now(), painel.semana);
      preferencias.current = exibido;
      salvarConvites(exibido, storage);
      abrir(solicitado);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [ativo, usuarioId, dia, painel, carregando, erro, tipo, focoAtivo, abrir]);
  const fechar = () => { if (!ocupado.current) setTipo(null); };
  const enviar = async (body: Record<string, unknown>) => {
    if (ocupado.current || !tipo || !painel || !usuarioId || !ativo) return;
    ocupado.current = true;setEnviando(true);setErroModal('');setConfirmacao('');
    controller.current?.abort();const pedido = new AbortController();controller.current = pedido;
    const versao = ++geracao.current;
    try {
      const dados = body.acao === 'responder' ? { ...body, periodo: tipo === 'semanal' ? painel.semana : painel.hoje } : body;
      const response = await fetch('/api/caipo/acompanhamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...dados, time_zone: fuso() }), signal: pedido.signal });
      const data = await response.json().catch(() => null) as { registro?: unknown; error?: unknown } | null;
      if (!response.ok || !registroValido(data?.registro, usuarioId)) throw new Error(typeof data?.error === 'string' ? data.error : 'Não foi possível salvar. Tente novamente.');
      if (pedido.signal.aborted || versao !== geracao.current) return;
      const registro = data!.registro as RegistroAcompanhamento;
      setPainel(atual => atual ? { ...atual, registros: { ...atual.registros, [registro.tipo]: registro } } : atual);
      if (body.acao === 'decidir' && body.aceitar === true) {
        setConfirmacao('Sugestão aplicada com sucesso!');
        window.dispatchEvent(new Event('caipo:acompanhamento-aplicado'));
      } else if (body.acao === 'decidir') setConfirmacao('Sugestão recusada. Seu planejamento foi mantido.');
      else if (body.acao === 'recalcular') setConfirmacao('Sugestões atualizadas com seu planejamento atual.');
    } catch (error) {
      if (!pedido.signal.aborted && versao === geracao.current) setErroModal(error instanceof Error ? error.message : 'Não foi possível salvar. Tente novamente.');
    } finally {
      if(versao===geracao.current){ocupado.current=false;setEnviando(false);if(!pedido.signal.aborted)setCarregando(false);}
    }
  };
  const registro = tipo ? painel?.registros[tipo] : null;
  const perguntas = tipo ? painel?.perguntas[tipo] ?? [] : [];
  const atual = perguntas[Math.min(passo, Math.max(0, perguntas.length - 1))];
  const selecionada = atual && atual.opcoes.some(o => o.id === respostas[atual.id]);

  const texto = convite && painel ? textoConvite(convite, painel.semanal.atrasado) : null;
  return <Contexto.Provider value={{ usuarioId, painel, carregando, erro, abrir }}>
    {children}
    {ativo && convite && texto && !tipo && !focoAtivo && <aside className={styles.invite} aria-labelledby="caipo-convite-titulo" role="region">
      <div className={styles.inviteHeading}><Image src="/chat/caipo-wink-avatar.svg" width={38} height={38} alt="" /><h2 id="caipo-convite-titulo">{texto.titulo}</h2></div>
      <p>{texto.descricao}</p>
      <div className={styles.inviteActions}><button type="button" className={styles.primary} onClick={() => abrir(convite)}>Responder</button><button type="button" className={styles.secondary} onClick={() => setConvite(null)}>Agora não</button></div>
    </aside>}
    {ativo && tipo && <PainelDialogo className={registro ? styles.dialogResultado : styles.dialog} titulo={tipo === 'semanal' && registro?.sugestoes.length ? 'Sugestão para a semana' : TITULOS[tipo]} fechar={fechar} bloqueado={enviando}>
      <div className={styles.body}>
        {tipo === 'semanal' && painel?.semanal.atrasado && <p className={styles.explanation}>Este feedback é sobre a semana passada. Considere seus estudos de {dataCurta(painel.semanal.inicio)} a {dataCurta(painel.semanal.fim)}; as sugestões serão para os próximos estudos.</p>}
        {erroModal && <p className={styles.error} role="alert">{erroModal}</p>}
        {confirmacao && <p className={styles.success} role="status">{confirmacao}</p>}
        {registro ? <>
          <p className={styles.summary}>{registro.resumo}</p>
          {registro.sugestoes.map(s => <article className={styles.suggestion} key={s.id}>
            <div className={styles.suggestionPreview}>
              <div>
                <h3>{s.titulo}</h3><p>{s.motivo}</p><p className={styles.change}>{s.descricao}</p>
              </div>
              <Image src="/auth/animations/originals/Caipo piscando.svg" className={styles.suggestionCaipo} width={107} height={122} alt="" />
            </div>
            {registro.decisoes[s.id] ? <span className={styles.status}>{registro.decisoes[s.id] === 'aplicada' ? '✓ Aplicada' : 'Recusada'}</span> : <>
              <p className={styles.explanation}>Confira o ajuste antes de salvar seu plano.</p>
              <div className={`${controles.acoes} ${styles.actions}`}>
                <button type="button" className={`${controles.botao} ${controles.secundario}`} disabled={enviando} onClick={() => void enviar({ acao: 'decidir', id: registro.id, sugestao_id: s.id, aceitar: false })}>Manter meu plano</button>
                <button type="button" className={`${controles.botao} ${controles.principal}`} disabled={enviando} aria-busy={enviando} onClick={() => void enviar({ acao: 'decidir', id: registro.id, sugestao_id: s.id, aceitar: true })}>{enviando ? 'Salvando...' : 'Aceitar e aplicar'}</button>
              </div>
            </>}
          </article>)}
          <button type="button" className={styles.refresh} disabled={enviando} onClick={() => void enviar({ acao: 'recalcular', id: registro.id })}>{enviando ? 'Aguarde...' : 'Atualizar sugestões'}</button>
        </> : carregando ? <SkeletonConteudo label="Preparando suas perguntas">
          <BlocoSkeleton largura="72%" altura="24px" />
          <BlocoSkeleton altura="44px" />
          <BlocoSkeleton altura="44px" />
        </SkeletonConteudo> : atual ? <form onSubmit={event => { event.preventDefault();if (!selecionada || enviando) return;if (passo < perguntas.length - 1) setPasso(p => p + 1);else void enviar({ acao: 'responder', tipo, respostas }); }}>
          <p className={styles.progress}>Pergunta {passo + 1} de {perguntas.length}</p>
          <h3 ref={perguntaTitulo} tabIndex={-1} className={styles.question}>{atual.texto}</h3>
          <fieldset className={styles.options} disabled={enviando}><legend className={styles.srOnly}>Escolha uma resposta</legend>{atual.opcoes.map(opcao => <label className={respostas[atual.id] === opcao.id ? styles.selected : ''} key={opcao.id}><input type="radio" name={atual.id} value={opcao.id} checked={respostas[atual.id] === opcao.id} onChange={() => setRespostas(prev => ({ ...prev, [atual.id]: opcao.id }))} /><span>{opcao.texto}</span></label>)}</fieldset>
          <div className={`${controles.acoes} ${styles.actions}`}>
            {passo > 0 && <button type="button" className={`${controles.botao} ${controles.secundario}`} disabled={enviando} onClick={() => setPasso(p => p - 1)}>Voltar</button>}
            <button className={`${controles.botao} ${controles.principal}`} type="submit" disabled={!selecionada || enviando} aria-busy={enviando}>
              {enviando ? 'Salvando...' : passo < perguntas.length - 1 ? 'Próxima' : 'Salvar respostas'}
            </button>
          </div>
        </form> : <p>Não foi possível preparar as perguntas. Feche e tente novamente.</p>}
      </div>
    </PainelDialogo>}
  </Contexto.Provider>;
}

function dataCurta(data: string): string { return `${data.slice(8, 10)}/${data.slice(5, 7)}`; }
