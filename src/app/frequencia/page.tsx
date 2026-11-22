'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ConversaCaipo from '@/components/caipo/ConversaCaipo';
import { useAcompanhamentoCaipo } from '@/components/caipo/AcompanhamentoCaipo';
import PainelDialogo from '@/components/conta/PainelDialogo';
import { SkeletonPagina } from '@/components/layout/Carregamento';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import { frequenciaTutorial } from '@/lib/tutorial-exemplos';
import controles from '@/components/conta/PainelDialogo.module.css';
import { useAuth } from '@/contexts/AuthContext';
import { useDataLocal } from '@/hooks/useDataLocal';
import { dataLocalIso, dataValida } from '@/lib/cronograma-acompanhamento';
import type { TipoAcompanhamento } from '@/types/acompanhamento-caipo';
import { PainelEstatisticas, PainelSequencia, formatarSemana, type FrequenciaData } from './PaineisFrequencia';
import styles from './frequencia.module.css';

type PainelFrequencia = 'sequencia' | 'estatisticas' | 'registros';

function GraficoSemana({ dias, hoje }: { dias: FrequenciaData['week']; hoje: string | null }) {
  const maximo = Math.max(0, ...dias.map(dia => dia.minutes));
  const passo = Math.max(20, Math.ceil(maximo / 80) * 20);
  const escala = [4, 3, 2, 1, 0].map(nivel => nivel * passo);

  return (
    <div className={styles.grafico}>
      <div className={styles.linhas} aria-hidden="true">
        {escala.map(valor => <div key={valor}><span>{valor}</span></div>)}
      </div>
      <ul className={styles.barras} aria-label="Minutos por dia da semana">
        {dias.map(dia => (
          <li key={dia.date} className={styles.barraDia}>
            <div className={styles.barraArea}>
              <div
                className={styles.barra}
                data-hoje={dia.date === hoje}
                data-vazio={dia.minutes === 0}
                style={{ height: `${dia.minutes / (passo * 4) * 100}%` }}
              >
                <span className={styles.valorBarra}>{dia.minutes}</span>
              </div>
            </div>
            <span className={styles.diaBarra}>{dia.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function FrequenciaPage() {
  const router = useRouter();
  const { usuario, loading } = useAuth();
  const acompanhamento = useAcompanhamentoCaipo();
  const demonstracao = Boolean(useTutorialCaipo()?.demonstracao);
  const dataLocal = useDataLocal();
  const dia = dataLocal ? dataLocalIso(dataLocal) : null;
  const usuarioId = usuario?.id;
  const [frequenciaReal, setFrequencia] = useState<FrequenciaData | null>(null);
  const [falha, setFrequenciaErro] = useState(false);
  const frequencia = demonstracao && dataLocal ? frequenciaTutorial(dataLocal) : frequenciaReal;
  const frequenciaErro = !demonstracao && falha;
  const [painelAberto, setPainelAberto] = useState<PainelFrequencia | null>(null);
  const [chatAberto, setChatAberto] = useState(false);
  const verificouAtalho = useRef(false);

  useEffect(() => {
    if (!loading && !usuario) router.push('/login');
  }, [usuario, loading, router]);

  useEffect(() => {
    if (!usuarioId || !dia || demonstracao) return;

    let cancelado = false;
    let pedido: AbortController | null = null;

    const atualizarFrequencia = async () => {
      pedido?.abort();
      const atual = new AbortController();
      pedido = atual;

      try {
        const response = await fetch('/api/frequencia', {
          cache: 'no-store',
          signal: atual.signal,
          headers: { 'x-time-zone': Intl.DateTimeFormat().resolvedOptions().timeZone },
        });
        if (!response.ok) throw new Error('Não foi possível carregar a frequência.');

        const data = await response.json() as FrequenciaData;
        if (cancelado || atual.signal.aborted) return;
        if (typeof data.has_history !== 'boolean' || !data.streak || !Number.isInteger(data.streak.current) || !Number.isInteger(data.streak.best) || typeof data.streak.active !== 'boolean') {
          throw new Error('Frequência inválida.');
        }
        setFrequencia(data);
        setFrequenciaErro(false);
        if (!verificouAtalho.current) {
          verificouAtalho.current = true;
          if (new URLSearchParams(window.location.search).get('ver') === 'sequencia') setPainelAberto('sequencia');
        }
      } catch {
        if (cancelado || atual.signal.aborted) return;
        setFrequenciaErro(true);
      }
    };

    const aoVoltar = () => { if (document.visibilityState === 'visible') void atualizarFrequencia(); };
    const aoRegistrarFoco = (event: Event) => {
      if ((event as CustomEvent<{ usuarioId?: string }>).detail?.usuarioId === usuarioId) void atualizarFrequencia();
    };

    void Promise.resolve().then(() => { if (!cancelado) void atualizarFrequencia(); });
    const intervalo = window.setInterval(aoVoltar, 30000);
    window.addEventListener('focus', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('caipo:foco-registrado', aoRegistrarFoco);

    return () => {
      cancelado = true;
      pedido?.abort();
      window.clearInterval(intervalo);
      window.removeEventListener('focus', aoVoltar);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('caipo:foco-registrado', aoRegistrarFoco);
    };
  }, [usuarioId, dia, demonstracao]);

  if (loading || !usuario || (!frequencia && !frequenciaErro)) return <SkeletonPagina pagina="frequencia" />;

  const ativa = frequencia?.streak.active === true;
  const temHistorico = frequencia?.has_history === true;
  const painelAcompanhamento = acompanhamento?.usuarioId === usuario.id ? acompanhamento.painel : null;
  const acompanhamentoPronto = Boolean(painelAcompanhamento && !acompanhamento?.carregando && !acompanhamento?.erro);
  const fecharPainel = () => setPainelAberto(null);
  const mostrarRegistros = () => setPainelAberto('registros');
  const abrirAcompanhamento = (tipo: TipoAcompanhamento) => {
    fecharPainel();
    acompanhamento?.abrir(tipo);
  };

  const acoesRegistros = (
    <>
      <button type="button" className={`${controles.botao} ${styles.botaoRegistros}`} data-tutorial="frequencia-feedback" onClick={mostrarRegistros}>Meus registros</button>
      <button type="button" className={`${styles.atalho} ${styles.registrar}`} data-tutorial="frequencia-registro-diario" onClick={() => abrirAcompanhamento('diario')} disabled={!demonstracao && !acompanhamentoPronto}>
        Registrar meu dia <span aria-hidden="true">→</span>
      </button>
    </>
  );

  const periodoDiario = painelAcompanhamento && dataValida(painelAcompanhamento.hoje)
    ? new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
        .format(new Date(`${painelAcompanhamento.hoje}T12:00:00Z`))
        .replace(/-feira/, '')
        .replace(/^./, letra => letra.toUpperCase())
    : null;
  const periodoSemanal = painelAcompanhamento && formatarSemana(painelAcompanhamento.semanal.inicio, painelAcompanhamento.semanal.fim);
  const dialogoRegistros = [
    { tipo: 'diario', titulo: 'Registro diário', periodo: periodoDiario, disponivel: true },
    { tipo: 'semanal', titulo: 'Revisão semanal', periodo: periodoSemanal, disponivel: painelAcompanhamento?.semanal.disponivel },
  ] as const;

  return (
    <div className={`${styles.pagina} caipo-content-in`} data-estudo="frequencia" data-tutorial="frequencia-painel" inert={demonstracao}>
      {frequenciaErro && (
        <p className={styles.aviso} role="alert">
          Não foi possível atualizar sua frequência. {frequencia ? 'Mantivemos os últimos dados carregados.' : 'Seus dados estão indisponíveis no momento.'}
        </p>
      )}

      <section className={styles.sequencia} data-ativa={ativa} data-tutorial="frequencia-resumo">
        <header className={styles.sequenciaCabecalho}>
          <h1>Frequência</h1>
          <p className={styles.estado}>{frequencia ? ativa ? 'ativada' : 'desativada' : 'indisponível'}</p>
        </header>
        <p className={styles.dias}><strong>{frequencia?.streak.current ?? '—'}</strong> <span>{frequencia?.streak.current === 1 ? 'dia' : 'dias'}</span></p>
        <div className={styles.sequenciaRodape}>
          <div className={styles.recorde}>
            <span>Melhor sequência</span>
            <strong>{frequencia ? `${frequencia.streak.best} ${frequencia.streak.best === 1 ? 'dia' : 'dias'}` : '—'}</strong>
          </div>
          <button type="button" className={`${controles.botao} ${styles.sequenciaBotao}`} data-tutorial="frequencia-sequencia" onClick={() => setPainelAberto('sequencia')} disabled={!frequencia}>
            Ver sequência
          </button>
        </div>
      </section>

      {!temHistorico && frequencia && (
        <section className={styles.primeiraSessao} aria-labelledby="frequencia-primeiro-foco" data-tutorial="frequencia-tempo">
          <div>
            <h2 id="frequencia-primeiro-foco">Comece com uma sessão de foco</h2>
            <p>Conclua uma sessão no Pomodoro para iniciar sua sequência e ver as estatísticas da semana.</p>
          </div>
          <Link href="/pomodoro" className={`${controles.botao} ${controles.principal}`}>Abrir Pomodoro</Link>
        </section>
      )}

      {temHistorico && frequencia && (
        <div className={styles.atividade}>
          <section className={styles.tempo} aria-labelledby="frequencia-tempo" data-tutorial="frequencia-tempo">
            <h2 id="frequencia-tempo">Tempo de estudo</h2>
            {ativa ? (
              <>
                <p>Minutos registrados nesta semana</p>
                <GraficoSemana dias={frequencia.week} hoje={dia} />
                <button className={styles.atalho} type="button" data-tutorial="frequencia-estatisticas" onClick={() => setPainelAberto('estatisticas')}>
                  Ver estatísticas <span aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <p className={styles.tempoPendente}>Conclua uma sessão no <Link href="/pomodoro">Pomodoro</Link> para registrar seu tempo de estudo de hoje.</p>
            )}
          </section>

          <div className={styles.acompanhamento}>
            <section className={styles.conversa} aria-labelledby="frequencia-conversa-titulo">
              <div className={styles.chamada}>
                <div>
                  <h2 id="frequencia-conversa-titulo">Como foi seu estudo?</h2>
                  <p>Conte o que funcionou e o que dificultou seu estudo de hoje.</p>
                </div>
                <Image src="/frequencia/caipo-repouso.png" width={93} height={106} loading="eager" unoptimized alt="" />
              </div>
              <button type="button" className={`${controles.botao} ${controles.principal} ${styles.botaoConversa}`} data-tutorial="frequencia-conversa" onClick={() => setChatAberto(true)}>
                Conversar com o Caipo
              </button>
            </section>
            {acoesRegistros}
          </div>
        </div>
      )}

      {!temHistorico && frequencia && (
        <details className={styles.maisAcoes}>
          <summary data-tutorial="frequencia-acompanhamento">Acompanhamento</summary>
          <div className={styles.atalhosAcompanhamento}>
            <button className={styles.atalho} type="button" data-tutorial="frequencia-conversa" onClick={() => setChatAberto(true)}>Conversar com o Caipo</button>
            {acoesRegistros}
          </div>
        </details>
      )}

      {frequencia && painelAberto === 'sequencia' && <PainelSequencia frequencia={frequencia} fechar={fecharPainel} />}
      {frequencia && painelAberto === 'estatisticas' && <PainelEstatisticas frequencia={frequencia} fechar={fecharPainel} />}
      {painelAberto === 'registros' && (
        <PainelDialogo titulo="Meus registros" fechar={fecharPainel} className={styles.registrosDialogo}>
          <p className={controles.texto}>Use o Registro diário depois de estudar e a Revisão semanal para fazer um balanço da semana.</p>
          {acompanhamento?.erro && <p className={controles.texto} role="alert">{acompanhamento.erro}</p>}
          <div className={styles.registrosLista}>
            {dialogoRegistros.map(({ tipo, titulo, periodo, disponivel }) => {
              const registro = painelAcompanhamento?.registros[tipo];
              return (
                <section className={styles.registro} key={tipo}>
                  <div><h3>{titulo}</h3>{periodo && <p>{periodo}</p>}</div>
                  <button
                    className={`${controles.botao} ${tipo === 'diario' ? controles.principal : controles.secundario}`}
                    type="button"
                    disabled={!acompanhamentoPronto || (!disponivel && !registro)}
                    onClick={() => abrirAcompanhamento(tipo)}
                  >
                    {registro ? 'Ver respostas' : 'Responder'}
                  </button>
                </section>
              );
            })}
          </div>
          <details className={styles.extrasRegistros}>
            <summary>Outros acompanhamentos</summary>
            {temHistorico && !ativa && <button type="button" className={styles.atalho} onClick={() => setPainelAberto('estatisticas')}>Ver estatísticas</button>}
            <button className={styles.atalho} type="button" disabled={!acompanhamentoPronto} onClick={() => abrirAcompanhamento('rotina')}>Antes de estudar</button>
            <Link className={styles.atalho} href="/feedback">Ver meu feedback</Link>
          </details>
          <button className={`${controles.botao} ${controles.secundario} ${styles.voltar}`} type="button" onClick={fecharPainel}>Voltar</button>
        </PainelDialogo>
      )}

      <ConversaCaipo key={usuario.id} aberto={chatAberto} usuario={usuario} onClose={() => setChatAberto(false)} />
    </div>
  );
}
