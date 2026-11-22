'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigationMenu } from '@/contexts/NavigationMenuContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { lerTutorialLocal, PASSOS_TUTORIAL, salvarTutorialLocal, type CacheTutorial, type StatusTutorial } from '@/lib/tutorial-caipo';
import CaipoTutorialMascot from './CaipoTutorialMascot';
import TutorialExperimento from './TutorialExperimento';
import styles from './TutorialCaipoProvider.module.css';

type Fase = 'convite' | 'guia' | 'conhecido' | 'fim' | null;
type Retangulo = { top: number; left: number; right: number; bottom: number };
interface ContextoTutorial {
  iniciar: () => void;
  disponivel: boolean;
  ativo: boolean;
  demonstracao: string | null;
  introducao: { verEtapas: () => void; sair: () => void } | null;
}
const Contexto = createContext<ContextoTutorial | null>(null);
export const useTutorialCaipo = () => useContext(Contexto);
const storage = () => { try { return window.localStorage; } catch { return null; } };
const statusValido = (value: unknown): value is StatusTutorial => value === 'pendente' || value === 'dispensado' || value === 'concluido';
const comando = (acao: 'abrir-cronograma' | 'fechar-cronograma', etapa?: number) => window.dispatchEvent(new CustomEvent('caipo:tutorial-comando', { detail: { acao, etapa } }));
const focoAtivo = () => document.body.dataset.caipoFocoAtivo === 'true';
const outroDialogo = () => !!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([data-testid="tutorial-caipo"]), [data-cronograma-integrado]:not([data-tutorial-demo])');
const visivel = (elemento: HTMLElement) => {
  if (elemento.checkVisibility?.() === false) return false;
  const r = elemento.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && getComputedStyle(elemento).visibility !== 'hidden';
};
const acharAlvo = (nome: string | undefined) => nome ? [...document.querySelectorAll<HTMLElement>(`[data-tutorial="${nome}"]`)].find(visivel) ?? null : null;

export function TutorialCaipoProvider({ children }: { children: ReactNode }) {
  const { usuario, loading, questionarioStatus } = useAuth();
  const pathname = usePathname();
  const permitido = /^\/(dashboard|cronograma|pomodoro|flashcards|frequencia|configuracoes)(\/|$)/.test(pathname);
  return <SessaoTutorial key={usuario?.id ?? 'sem-conta'} usuarioId={usuario?.id ?? null} nome={usuario?.nome ?? ''}
    permitido={!loading && !!usuario && questionarioStatus === 'concluido' && permitido}>{children}</SessaoTutorial>;
}

function SessaoTutorial({ children, usuarioId, nome, permitido }: { children: ReactNode; usuarioId: string | null; nome: string; permitido: boolean }) {
  const router = useRouter(), pathname = usePathname();
  const { setMenuAberto } = useNavigationMenu();
  const { notificarErro } = useNotificacao();
  const [fase, setFase] = useState<Fase>(null), [indice, setIndice] = useState(0);
  const [status, setStatus] = useState<StatusTutorial | null>(null);
  const [retangulo, setRetangulo] = useState<Retangulo | null>(null);
  const [janela, setJanela] = useState({ largura: 1280, altura: 800 });
  const [alturaCoach, setAlturaCoach] = useState(340);
  const [recolhido, setRecolhido] = useState(false);
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);
  const [passoPronto, setPassoPronto] = useState<string | null>(null);
  const coach = useRef<HTMLDivElement>(null), titulo = useRef<HTMLHeadingElement>(null);
  const alvo = useRef<HTMLElement | null>(null), focoAnterior = useRef<HTMLElement | null>(null);
  const oferecido = useRef(false), encerrado = useRef<CacheTutorial | null>(null), geracao = useRef(0);
  const aberto = fase !== null;
  const conviteNaPagina = fase === 'convite' && pathname === '/dashboard';
  const camadaAberta = aberto && !conviteNaPagina;
  const passo = PASSOS_TUTORIAL[indice];
  const pronto = fase !== 'guia' || (pathname === passo.rota && passoPronto === passo.id);

  const persistir = useCallback(async (value: Exclude<StatusTutorial, 'pendente'>) => {
    if (!usuarioId) return;
    const versao = geracao.current;
    const atual = encerrado.current?.status === 'concluido' ? 'concluido' : value;
    const registro: CacheTutorial = { status: atual, sincronizar: true };
    encerrado.current = registro;setStatus(atual);salvarTutorialLocal(usuarioId, registro, storage());
    try {
      const response = await fetch('/api/usuario/tutorial', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: atual }) });
      const data = await response.json().catch(() => null);
      if (!response.ok || !statusValido(data?.status) || data.status === 'pendente' || versao !== geracao.current) return;
      const salvo: CacheTutorial = { status: data.status, sincronizar: false };
      encerrado.current = salvo;setStatus(salvo.status);salvarTutorialLocal(usuarioId, salvo, storage());
    } catch { /* Keep the local choice and retry synchronization next visit. */ }
  }, [usuarioId]);

  useEffect(() => {
    if (!permitido || !usuarioId) return;
    const pedido = new AbortController(), versao = ++geracao.current;
    const carregar = async () => {
      const local = lerTutorialLocal(usuarioId, storage());
      encerrado.current = local;
      if (local) setStatus(local.status);
      try {
        const response = await fetch('/api/usuario/tutorial', { cache: 'no-store', signal: pedido.signal });
        const data = await response.json().catch(() => null);
        if (!response.ok || !statusValido(data?.status) || pedido.signal.aborted || versao !== geracao.current) return;
        if (local?.sincronizar) { await persistir(local.status);return; }
        const remoto = data.status as StatusTutorial;
        const escolhido = remoto === 'concluido' ? remoto : local?.status ?? remoto;
        setStatus(escolhido);
        if (escolhido !== 'pendente') {
          const salvo: CacheTutorial = { status: escolhido, sincronizar: false };
          encerrado.current = salvo;salvarTutorialLocal(usuarioId, salvo, storage());
        }
      } catch { /* A failed status lookup never starts the tutorial by assumption. */ }
    };
    void carregar();
    return () => { pedido.abort();geracao.current = versao + 1; };
  }, [permitido, usuarioId, persistir]);

  useEffect(() => {
    if (!permitido || status !== 'pendente' || oferecido.current || fase) return;
    let timer: number;
    const tentar = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== 'visible' || focoAtivo() || outroDialogo()) return;
      timer = window.setTimeout(() => {
        if (oferecido.current || document.visibilityState !== 'visible' || focoAtivo() || outroDialogo()) return;
        oferecido.current = true;focoAnterior.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setMenuAberto(false);setFase('convite');
      }, 1200);
    };
    tentar();
    const observar = new MutationObserver(tentar);
    observar.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal', 'data-caipo-foco-ativo'] });
    window.addEventListener('focus', tentar);document.addEventListener('visibilitychange', tentar);
    return () => { window.clearTimeout(timer);observar.disconnect();window.removeEventListener('focus', tentar);document.removeEventListener('visibilitychange', tentar); };
  }, [permitido, status, fase, setMenuAberto]);

  useEffect(() => {
    if (permitido || !aberto) return;
    const timer = window.setTimeout(() => { comando('fechar-cronograma');setFase(null); }, 0);
    return () => window.clearTimeout(timer);
  }, [permitido, aberto]);

  const sair = useCallback(() => {
    oferecido.current = true;comando('fechar-cronograma');
    setFase(null);setConfirmandoSaida(false);setRetangulo(null);alvo.current = null;
    void persistir(encerrado.current?.status === 'concluido' || fase === 'fim' ? 'concluido' : 'dispensado');
    window.setTimeout(() => {
      const anterior = focoAnterior.current;
      const restauravel = anterior?.isConnected && anterior !== document.body && anterior !== document.documentElement
        && visivel(anterior) && !anterior.closest('[data-testid="tutorial-caipo"]');
      const destino = restauravel ? anterior
        : document.querySelector<HTMLElement>('main h1, main h2, main');
      if (!destino) return;
      const temporario = !destino.hasAttribute('tabindex') && !destino.matches('button,a[href],input,select,textarea');
      if (temporario) destino.setAttribute('tabindex', '-1');
      destino.focus({ preventScroll: true });
      if (temporario) destino.addEventListener('blur', () => destino.removeAttribute('tabindex'), { once: true });
    }, 0);
  }, [fase, persistir]);

  const iniciar = useCallback(() => {
    if (!permitido) { notificarErro('Conclua seu perfil inicial para conhecer todos os recursos do Caipo.');return; }
    if (focoAtivo() || outroDialogo()) { notificarErro('Encerre a sessão de foco ou feche a janela aberta para iniciar o tutorial.');return; }
    oferecido.current = true;focoAnterior.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMenuAberto(false);setIndice(0);setConfirmandoSaida(false);setPassoPronto(null);setFase('convite');
    if (pathname !== '/dashboard') router.push('/dashboard');
  }, [permitido, notificarErro, setMenuAberto, pathname, router]);

  const ir = useCallback((proximo: number) => {
    const destino = PASSOS_TUTORIAL[proximo];
    if (!destino) return;
    if (!destino.etapaWizard) comando('fechar-cronograma');
    setRetangulo(null);alvo.current = null;setPassoPronto(null);setMenuAberto(false);setRecolhido(false);setIndice(proximo);setFase('guia');
    if (pathname !== destino.rota) router.push(destino.rota);
  }, [pathname, router, setMenuAberto]);

  const proximo = useCallback(() => {
    if (indice === PASSOS_TUTORIAL.length - 1) { comando('fechar-cronograma');setFase('fim');void persistir('concluido');return; }
    ir(indice + 1);
  }, [indice, ir, persistir]);

  useEffect(() => {
    if (!aberto) return;
    document.body.dataset.caipoTutorialAtivo = 'true';
    window.dispatchEvent(new CustomEvent('caipo:tutorial-estado', { detail: { ativo: true, usuarioId } }));
    return () => {
      delete document.body.dataset.caipoTutorialAtivo;
      comando('fechar-cronograma');
      window.dispatchEvent(new CustomEvent('caipo:tutorial-estado', { detail: { ativo: false, usuarioId } }));
    };
  }, [aberto, usuarioId]);

  useEffect(() => {
    if (fase !== 'guia' || pathname !== passo.rota) return;
    const timer = window.setTimeout(() => {
      if (passo.etapaWizard) comando('abrir-cronograma', passo.etapaWizard);
    }, 30);
    return () => window.clearTimeout(timer);
  }, [fase, pathname, passo]);

  // Wait for the real destination and its layout before revealing the next speech.
  // No step advances automatically: the reader decides when to continue.
  useEffect(() => {
    if (fase !== 'guia' || pathname !== passo.rota) return;
    let timer: number, anterior = '', estavel = 0;
    const inicio = performance.now();
    const verificar = () => {
      const elemento = acharAlvo(passo.alvo) ?? acharAlvo(passo.alternativa);
      const r = elemento?.getBoundingClientRect();
      const posicao = r ? [r.top, r.left, r.width, r.height].map(Math.round).join(',') : '';
      estavel = posicao && posicao === anterior ? estavel + 1 : 0;anterior = posicao;
      if ((elemento && estavel >= 2 && performance.now() - inicio >= 360) || performance.now() - inicio >= 4500) {
        setPassoPronto(passo.id);return;
      }
      timer = window.setTimeout(verificar, 100);
    };
    timer = window.setTimeout(verificar, 100);
    return () => window.clearTimeout(timer);
  }, [fase, pathname, passo]);

  useEffect(() => {
    if (!camadaAberta) return;
    const medirCoach = () => { if (coach.current) setAlturaCoach(coach.current.offsetHeight); };
    const observer = new ResizeObserver(medirCoach);if (coach.current) observer.observe(coach.current);
    const timer = window.setTimeout(() => { medirCoach();titulo.current?.focus({ preventScroll: true }); }, 0);
    return () => { observer.disconnect();window.clearTimeout(timer); };
  }, [camadaAberta, fase, indice, pronto, confirmandoSaida]);

  useEffect(() => {
    if (!camadaAberta) return;
    const propriedade = '--caipo-tutorial-altura';
    const anterior = document.body.style.getPropertyValue(propriedade);
    document.body.style.setProperty(propriedade, `${alturaCoach}px`);
    return () => { if (anterior) document.body.style.setProperty(propriedade, anterior);else document.body.style.removeProperty(propriedade); };
  }, [camadaAberta, alturaCoach]);

  useEffect(() => {
    if (!camadaAberta) return;
    let frame = 0, anterior: HTMLElement | null = null;
    const medir = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const largura = window.innerWidth, altura = window.innerHeight;
        const compacto = largura < 780;
        setJanela(atual => atual.largura === largura && atual.altura === altura ? atual : { largura, altura });
        const elemento = fase === 'guia' && pathname === passo.rota ? acharAlvo(passo.alvo) ?? acharAlvo(passo.alternativa) : null;
        alvo.current = elemento;
        if (elemento && elemento !== anterior) {
          anterior = elemento;resizeAlvo.disconnect();resizeAlvo.observe(elemento);
          const espaco = altura - alturaCoach - 100;
          elemento.scrollIntoView({ block: compacto || elemento.getBoundingClientRect().height > espaco ? 'start' : 'center', inline: 'nearest', behavior: 'auto' });
        }
        const r = elemento?.getBoundingClientRect();
        const margem = 8;
        const topo = compacto ? document.querySelector('.app-main')?.getBoundingClientRect().top ?? 0 : 0;
        const base = compacto ? altura - alturaCoach - 12 : altura;
        const limite = r && {
          top: Math.max(margem, topo, r.top - 6),
          left: Math.max(margem, r.left - 6),
          right: Math.min(largura - margem, r.right + 6),
          bottom: Math.min(base, altura - margem, r.bottom + 6),
        };
        const novo = limite && limite.right > limite.left && limite.bottom > limite.top ? limite : null;
        setRetangulo(atual => JSON.stringify(atual) === JSON.stringify(novo) ? atual : novo);
      });
    };
    const resizeAlvo = new ResizeObserver(medir);
    medir();
    const observer = new MutationObserver(medir);
    observer.observe(document.body, { subtree: true, childList: true });
    window.addEventListener('resize', medir);document.addEventListener('scroll', medir, true);
    return () => { cancelAnimationFrame(frame);observer.disconnect();resizeAlvo.disconnect();window.removeEventListener('resize', medir);document.removeEventListener('scroll', medir, true); };
  }, [camadaAberta, fase, indice, pathname, passo, alturaCoach, pronto, confirmandoSaida]);

  useEffect(() => {
    if (!camadaAberta) return;
    const teclado = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const lista = event.target instanceof HTMLElement ? event.target.closest('[role="listbox"]') : null;
        if (passo.interativo && lista && alvo.current?.contains(lista)) return;
        event.preventDefault();event.stopImmediatePropagation();setConfirmandoSaida(value => !value);return;
      }
      if (event.key !== 'Tab') return;
      const seletor = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),details > summary,[tabindex="0"]';
      const permitirAlvo = fase === 'guia' && passo.interativo && pronto && !confirmandoSaida;
      const controles = [...coach.current?.querySelectorAll<HTMLElement>(seletor) ?? [], ...(permitirAlvo ? alvo.current?.querySelectorAll<HTMLElement>(seletor) ?? [] : [])].filter(visivel);
      if (permitirAlvo && alvo.current?.matches(seletor)) controles.push(alvo.current);
      if (!controles.length) { event.preventDefault();return; }
      const atual = controles.indexOf(document.activeElement as HTMLElement), proximoIndice = atual < 0 ? event.shiftKey ? controles.length - 1 : 0 : (atual + (event.shiftKey ? -1 : 1) + controles.length) % controles.length;
      event.preventDefault();controles[proximoIndice].focus();
    };
    const clicar = (event: MouseEvent) => {
      if (fase !== 'guia' || passo.id !== 'criar' || !alvo.current?.contains(event.target as Node)) return;
      if (!pronto || confirmandoSaida) { event.preventDefault();event.stopImmediatePropagation();return; }
      event.preventDefault();event.stopImmediatePropagation();proximo();
    };
    document.addEventListener('keydown', teclado, true);document.addEventListener('click', clicar, true);
    return () => { document.removeEventListener('keydown', teclado, true);document.removeEventListener('click', clicar, true); };
  }, [camadaAberta, fase, passo, proximo, pronto, confirmandoSaida]);

  const localizacao = useMemo(() => {
    const largura = Math.min(620, janela.largura - 32), altura = Math.min(alturaCoach, janela.altura - 32);
    if (janela.largura < 780) return { left: 12, bottom: 12, width: janela.largura - 24 };
    let left = janela.largura - largura - 24, top = janela.altura - altura - 24;
    if (retangulo && !confirmandoSaida && pronto) {
      if (retangulo.right + largura + 24 <= janela.largura) { left = retangulo.right + 16;top = Math.max(16, retangulo.top); }
      else if (retangulo.left - largura - 24 >= 0) { left = retangulo.left - largura - 16;top = Math.max(16, retangulo.top); }
      else if (retangulo.top - altura - 24 >= 0) { left = (janela.largura - largura) / 2;top = retangulo.top - altura - 16; }
      else if (retangulo.bottom + altura + 24 < janela.altura) { left = (janela.largura - largura) / 2;top = retangulo.bottom + 16; }
    } else { left = (janela.largura - largura) / 2;top = (janela.altura - altura) / 2; }
    return { left: Math.max(16, Math.min(janela.largura - largura - 16, left)), top: Math.max(16, Math.min(janela.altura - altura - 16, top)), width: largura };
  }, [janela, retangulo, alturaCoach, confirmandoSaida, pronto]);

  const primeiroNome = nome.trim().split(/\s+/)[0];
  const demonstracao = permitido && fase === 'guia' && pathname === passo.rota ? passo.id : null;
  const contexto = useMemo(() => ({
    iniciar, disponivel: permitido, ativo: aberto, demonstracao,
    introducao: conviteNaPagina ? { verEtapas: () => ir(0), sair } : null,
  }), [iniciar, permitido, aberto, demonstracao, conviteNaPagina, ir, sair]);

  return <Contexto.Provider value={contexto}>
    {children}
    {camadaAberta && permitido && <div className={styles.layer}>
      {retangulo && fase === 'guia' && pronto && !confirmandoSaida ? <>
        <div className={styles.scrim} style={{ top: 0, left: 0, right: 0, height: retangulo.top }} />
        <div className={styles.scrim} style={{ top: retangulo.top, left: 0, width: retangulo.left, height: Math.max(0, retangulo.bottom - retangulo.top) }} />
        <div className={styles.scrim} style={{ top: retangulo.top, left: retangulo.right, right: 0, height: Math.max(0, retangulo.bottom - retangulo.top) }} />
        <div className={styles.scrim} style={{ top: retangulo.bottom, left: 0, right: 0, bottom: 0 }} />
        <div className={styles.spotlight} style={{ top: retangulo.top, left: retangulo.left, width: Math.max(0, retangulo.right - retangulo.left), height: Math.max(0, retangulo.bottom - retangulo.top) }} />
        {!passo.interativo && <div className={styles.blockTarget} style={{ top: retangulo.top, left: retangulo.left, width: Math.max(0, retangulo.right - retangulo.left), height: Math.max(0, retangulo.bottom - retangulo.top) }} />}
      </> : <div className={`${styles.scrim} ${styles.full}`} />}
      <div ref={coach} className={styles.coach} style={localizacao} role={confirmandoSaida ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="tutorial-caipo-titulo" aria-describedby="tutorial-caipo-fala" aria-busy={!pronto && !confirmandoSaida} data-testid="tutorial-caipo" data-ready={pronto} data-confirming-exit={confirmandoSaida} data-step-id={fase === 'guia' ? passo.id : fase}>
        <div className={styles.character}><CaipoTutorialMascot expressao={confirmandoSaida ? 'atento' : fase === 'fim' || fase === 'conhecido' ? 'celebrando' : fase === 'guia' ? passo.expressao : 'acolhedor'} /></div>
        <div className={styles.bubble}>
          <header className={styles.header}>
            <span className={styles.label}>
              Caipo <span>{fase === 'guia' && !confirmandoSaida ? passo.secao ?? 'Vamos conhecer' : 'Vamos conversar'}</span>
              {demonstracao && demonstracao !== 'configuracoes' && !confirmandoSaida && <span className={styles.demo}>Dados fictícios para demonstração</span>}
            </span>
            <button type="button" className={styles.exit} aria-label="Fechar tutorial" onClick={() => setConfirmandoSaida(value => !value)}><span aria-hidden="true">×</span></button>
          </header>
          {fase === 'guia' && !confirmandoSaida && <div className={styles.progress}><span>Passo {indice + 1} de {PASSOS_TUTORIAL.length}</span><div aria-hidden="true"><i style={{ width: `${(indice + 1) / PASSOS_TUTORIAL.length * 100}%` }} /></div></div>}
          <div className={styles.content} aria-label="Explicação" tabIndex={0} key={`${fase}-${indice}-${pronto}-${confirmandoSaida}`}>
            <h2 id="tutorial-caipo-titulo" ref={titulo} tabIndex={-1}>{confirmandoSaida ? 'Quer encerrar o passeio?' : !pronto ? 'Vamos para a próxima parada…' : fase === 'convite' ? 'Você já sabe como o Caipo funciona?' : fase === 'conhecido' ? 'Que bom ter você por aqui!' : fase === 'fim' ? 'Agora é com você!' : passo.titulo}</h2>
            {confirmandoSaida ? <p id="tutorial-caipo-fala" className={styles.speech}>Tudo bem parar por aqui! Quando quiser, você pode recomeçar em Configurações → Rever tutorial.</p>
              : !pronto ? <div id="tutorial-caipo-fala" className={styles.typing} role="status"><span aria-hidden="true"><i /><i /><i /></span>Estou preparando a explicação.</div>
              : <>
                {fase === 'guia' && passo.interativo && janela.largura < 780 && <button type="button" className={styles.collapse} aria-expanded={!recolhido} aria-controls="tutorial-caipo-explicacao" onClick={() => setRecolhido(value => !value)}>{recolhido ? 'Mostrar explicação' : 'Recolher explicação'} <span aria-hidden="true">{recolhido ? '⌄' : '⌃'}</span></button>}
                <div id="tutorial-caipo-explicacao" hidden={fase === 'guia' && passo.interativo && janela.largura < 780 && recolhido}>
                  <p id="tutorial-caipo-fala" className={styles.speech}>{fase === 'convite' ? `Oi${primeiroNome ? `, ${primeiroNome}` : ''}! Vamos passear pelo aplicativo? Eu te mostro como organizar os estudos e usar cada recurso. Você decide quando avançar.` : fase === 'conhecido' ? 'Fico feliz! Aproveite o Caipo no seu ritmo. Se quiser me chamar para mostrar alguma coisa depois, o tutorial fica nas Configurações.' : fase === 'fim' ? 'Foi um prazer te acompanhar! Comece pelo que cabe no seu dia, pratique com os cartões e me chame quando quiser conversar. Descansar também faz parte!' : passo.mensagem}</p>
                  {fase === 'guia' && <TutorialExperimento passoId={passo.id} />}
                  {fase === 'guia' && passo.dica && <p className={styles.tip}>{passo.dica}</p>}
                </div>
              </>}
          </div>
          <footer className={styles.actions}>
            {confirmandoSaida ? <><button type="button" className={styles.secondary} onClick={sair}>Sair do tutorial</button><button type="button" className={styles.primary} onClick={() => setConfirmandoSaida(false)}>Continuar tutorial</button></>
              : fase === 'convite' ? <><button type="button" className={styles.secondary} onClick={() => { setFase('conhecido');void persistir('dispensado'); }}>Já sei</button><button type="button" className={styles.primary} onClick={() => ir(0)}>Quero conhecer</button></>
              : fase === 'conhecido' ? <button type="button" className={styles.primary} onClick={sair}>Vamos estudar!</button>
              : fase === 'fim' ? <button type="button" className={styles.primary} onClick={sair}>Explorar o Caipo</button>
              : <><button type="button" className={styles.secondary} disabled={!pronto} onClick={() => indice === 0 ? setFase('convite') : ir(indice - 1)}>Voltar</button><button type="button" className={styles.primary} disabled={!pronto} onClick={proximo}>{indice === PASSOS_TUTORIAL.length - 1 ? 'Concluir tutorial' : passo.id === 'criar' ? 'Abrir demonstração' : 'Próximo'} <span aria-hidden="true">→</span></button></>}
          </footer>
        </div>
      </div>
    </div>}
  </Contexto.Provider>;
}
