'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import TutorialIntro from '@/components/tutorial/TutorialIntro';
import { BlocoSkeleton, SkeletonConteudo, SkeletonPagina, Spinner } from '@/components/layout/Carregamento';
import { useDataLocal } from '@/hooks/useDataLocal';
import { resumoDoDia } from '@/lib/cronograma-dia';
import { dataLocalIso, chaveEstudo, type CronogramaDia } from '@/lib/cronograma-acompanhamento';
import { saudacaoPorNome } from '@/lib/saudacao';
import { CRONOGRAMA_TUTORIAL, cronogramaDiaTutorial } from '@/lib/tutorial-exemplos';
import './dashboard.css';

interface OfensivaData { streak_atual: number; frequencia_ativa: boolean; }
interface CronogramaData {
  id: string;
  nome: string;
  dias_disponiveis?: number[];
  sessoes: Array<{ id?: string; materia: string; dia_semana: number; horario_inicio: string; horario_fim: string; tipo?: string | null }>;
}
interface DashboardSummary {
  error?: string;
  ofensiva?: OfensivaData & { error?: string };
  cronograma?: { cronograma?: CronogramaData | null; error?: string; questionario_pendente?: boolean };
  config?: { config?: { tempo_foco: number }; error?: string; questionario_pendente?: boolean };
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function formatarData(data: Date) {
  const dataFormatada = dateFormatter.format(data).replace('-feira,', ',');
  return dataFormatada.charAt(0).toUpperCase() + dataFormatada.slice(1);
}

export default function DashboardPage() {
  const router = useRouter();
  const tutorial = useTutorialCaipo();
  const { usuario, loading, questionarioStatus, refreshQuestionario } = useAuth();
  const [resumo, setResumo] = useState<{ usuarioId: string; data: string; summary: DashboardSummary; planoDoDia: CronogramaDia | null } | null>(null);
  const [summaryError, setSummaryError] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const dataLocal = useDataLocal();
  const dia = dataLocal ? dataLocalIso(dataLocal) : null;
  const usuarioId = usuario?.id;
  const dadosAtuais = resumo?.usuarioId === usuarioId && resumo?.data === dia ? resumo : null;
  const demonstracao = tutorial?.demonstracao === 'inicio';
  const summary: DashboardSummary | undefined = demonstracao ? {
    ofensiva: { streak_atual: 3, frequencia_ativa: true },
    cronograma: { cronograma: CRONOGRAMA_TUTORIAL },
    config: { config: { tempo_foco: 25 } },
  } : dadosAtuais?.summary;

  const carregarResumo = useCallback(async (signal?: AbortSignal) => {
    if (!usuarioId || !dia || signal?.aborted) return;
    setSummaryLoading(true);
    setSummaryError(false);
    try {
      const [response, planoDoDia] = await Promise.all([
        fetch('/api/dashboard/summary', { cache: 'no-store', signal, headers: { 'x-time-zone': Intl.DateTimeFormat().resolvedOptions().timeZone } }),
        fetch('/api/cronograma/dia?data=' + dia, { cache: 'no-store', signal })
          .then(async resposta => {
            if (!resposta.ok) return null;
            const plano = await resposta.json() as CronogramaDia;
            return plano.data === dia && Array.isArray(plano.itens) ? plano : null;
          }).catch(() => null),
      ]);
      if (!response.ok) throw new Error('Não foi possível carregar o resumo.');
      const data: DashboardSummary = await response.json();
      if (data.error) throw new Error(data.error);
      if (signal?.aborted) return;
      setResumo({ usuarioId, data: dia, summary: data, planoDoDia });
    } catch (error) {
      if (signal?.aborted) return;
      console.error('Erro ao carregar dados do dashboard:', error);
      setSummaryError(true);
    } finally {
      if (!signal?.aborted) setSummaryLoading(false);
    }
  }, [usuarioId, dia]);

  useEffect(() => {
    if (!loading && !usuario) router.replace('/login');
  }, [usuario, loading, router]);

  useEffect(() => {
    if (!usuarioId || !dia || demonstracao) return;
    let cancelado = false, pedido: AbortController | null = null;
    const atualizar = () => {
      if (cancelado || document.visibilityState !== 'visible') return;
      pedido?.abort();pedido = new AbortController();void carregarResumo(pedido.signal);
    };
    const aoRegistrarFoco = (event: Event) => {
      if ((event as CustomEvent<{ usuarioId?: string }>).detail?.usuarioId === usuarioId) atualizar();
    };
    void Promise.resolve().then(atualizar);
    window.addEventListener('focus', atualizar);
    document.addEventListener('visibilitychange', atualizar);
    window.addEventListener('caipo:foco-registrado', aoRegistrarFoco);
    return () => {
      cancelado = true;pedido?.abort();window.removeEventListener('focus', atualizar);
      document.removeEventListener('visibilitychange', atualizar);
      window.removeEventListener('caipo:foco-registrado', aoRegistrarFoco);
    };
  }, [usuarioId, dia, demonstracao, carregarResumo]);

  if (loading || !usuario) return <SkeletonPagina pagina="inicio" />;

  if (tutorial?.introducao) return <TutorialIntro {...tutorial.introducao} />;

  const primeiroNome = usuario.nome?.trim().split(/\s+/)[0] || 'Usuário';
  const ofensiva = summary?.ofensiva;
  const frequenciaAtiva = ofensiva?.frequencia_ativa === true;
  const dias = ofensiva && !ofensiva.error ? ofensiva.streak_atual : null;
  const cronograma = summary?.cronograma?.cronograma;
  const tempoFoco = summary?.config?.config?.tempo_foco;
  const carregandoResumo = summaryLoading && !summary;
  const pendente = questionarioStatus === 'pendente';
  const falhaParcial = Boolean(ofensiva?.error || (summary?.cronograma?.error && !summary.cronograma.questionario_pendente) || (summary?.config?.error && !summary.config.questionario_pendente));
  const hoje = cronograma && dataLocal ? resumoDoDia(cronograma.sessoes, dataLocal) : null;
  const planoDoDia = demonstracao && dia ? cronogramaDiaTutorial(dia) : dadosAtuais?.planoDoDia;
  const sessoesComProgresso = planoDoDia?.itens.filter(item => item.disponivel) ?? [];
  const atividadesFixas = hoje?.sessoes.filter(sessao => sessao.tipo === 'atividade_fixa' || sessao.tipo === 'pausa') ?? [];
  const proximaSessao = sessoesComProgresso.find(item => item.status !== 'concluido');
  const materiaProxima = proximaSessao?.materia ?? (!planoDoDia ? hoje?.sessoes.find(sessao => !['pausa', 'atividade_fixa'].includes(sessao.tipo ?? ''))?.materia : undefined);
  const destinoEstudo = proximaSessao
    ? `/pomodoro?${new URLSearchParams({ sessao: proximaSessao.sessao_id, data: proximaSessao.data_original })}`
    : '/pomodoro';
  const sessoes = planoDoDia ? [
    ...sessoesComProgresso.map(sessao => ({
      id: chaveEstudo(sessao), materia: sessao.materia, tipo: sessao.tipo, inicio: sessao.horario_inicio, fim: sessao.horario_fim,
      status: sessao.status === 'concluido' ? 'Concluída' : sessao.status === 'em_andamento' ? 'Em andamento' : sessao === proximaSessao ? 'A seguir' : 'Planejada',
    })),
    ...atividadesFixas.map((sessao, index) => ({
      id: sessao.id ?? `fixa-${index}`, materia: sessao.materia, tipo: sessao.tipo, inicio: sessao.horario_inicio, fim: sessao.horario_fim, status: '',
    })),
  ].sort((a, b) => a.inicio.localeCompare(b.inicio)) : hoje?.sessoes.map((sessao, index) => ({
    id: sessao.id ?? `sessao-${index}`, materia: sessao.materia, tipo: sessao.tipo, inicio: sessao.horario_inicio, fim: sessao.horario_fim,
    status: '',
  })) ?? [];

  return (
    <div className="dashboard-page home-page caipo-content-in" inert={demonstracao}>
      {!demonstracao && (summaryError || falhaParcial) && (
        <div className="home-notice" role="alert">
          <span>Não foi possível carregar todos os seus dados.</span>
          <button type="button" disabled={summaryLoading} onClick={() => void carregarResumo()}>
            {summaryLoading ? 'Carregando...' : 'Tentar novamente'}
          </button>
        </div>
      )}
      {pendente && (
        <div className="home-notice">
          <span>Responda ao questionário inicial para liberar o cronograma e o Pomodoro.</span>
          <Link href="/questionario">Abrir questionário</Link>
        </div>
      )}
      {questionarioStatus === 'erro' && (
        <div className="home-notice" role="alert">
          <span>Não foi possível verificar o questionário.</span>
          <button type="button" onClick={() => void refreshQuestionario()}>Tentar novamente</button>
        </div>
      )}


      <section data-tutorial="inicio-resumo" className="home-grid" aria-label="Resumo dos seus estudos" aria-busy={carregandoResumo}>
        <section className="home-welcome" aria-labelledby="welcome-title">
          <div className="home-greeting">
            <p>{saudacaoPorNome(primeiroNome)}</p>
            <h1 id="welcome-title" title={primeiroNome}>{primeiroNome}!</h1>
            <p>Vamos estudar?</p>
          </div>
          <Link className="home-action home-action-yellow" href={pendente ? '/questionario' : destinoEstudo}>
            <span>{pendente ? 'Abrir questionário' : materiaProxima ? `Começar ${materiaProxima}` : 'Abrir Pomodoro'}</span>
          </Link>
        </section>

        <Link href="/frequencia" className={`home-frequency${frequenciaAtiva ? '' : ' home-frequency--inactive'}`}
          aria-labelledby="home-frequency-title" aria-describedby={dias !== null ? 'home-frequency-streak' : undefined}>
          <div className="home-frequency-content">
            <h2 id="home-frequency-title">Frequência {dias !== null && <span>{frequenciaAtiva ? 'ativada' : 'desativada'}</span>}</h2>
            {carregandoResumo ? <SkeletonConteudo label="Carregando sequência"><BlocoSkeleton largura="88px" altura="38px" /></SkeletonConteudo>
              : <div id="home-frequency-streak" className="home-streak" data-digits={Math.min(4, String(dias ?? '').length)}>
                <strong>{dias ?? '—'}</strong>{dias !== null && <> <span>{dias === 1 ? 'dia' : 'dias'}</span></>}
              </div>}
          </div>
          {dias !== null && (
            <Image className="home-frequency-mascot" src={frequenciaAtiva ? '/dashboard/caipo-wink.svg' : '/dashboard/caipo-cry.svg'}
              alt="" width={337} height={383} unoptimized />
          )}
        </Link>

        <section className="home-pomodoro" aria-labelledby="home-pomodoro-title">
          <h2 id="home-pomodoro-title">Pomodoro</h2>
          {carregandoResumo ? <SkeletonConteudo label="Carregando tempo de foco"><BlocoSkeleton largura="100px" altura="38px" /></SkeletonConteudo>
            : <p className="home-focus-duration" data-digits={String(tempoFoco ?? '').length}><strong>{tempoFoco ?? '—'}</strong><span>min</span></p>}
          <Link className="home-action home-pomodoro-link" href="/pomodoro" aria-label="Abrir Pomodoro">
            <span>Abrir Pomodoro</span>
            <Image src="/design-caipo/play.svg" alt="" width={119} height={121} />
          </Link>
        </section>

        <section className="home-schedule" aria-labelledby="home-schedule-title">
          <h2 id="home-schedule-title">Cronograma<span> do dia</span></h2>
          <div className="home-schedule-surface">
            {dataLocal && <p className="home-schedule-date">{formatarData(dataLocal)}</p>}
            {carregandoResumo ? <Spinner label="Consultando cronograma de hoje" /> : !cronograma && !planoDoDia?.nome ? (
              <p className="home-schedule-empty">{summaryError || summary?.cronograma?.error && !pendente ? 'Seu cronograma está indisponível no momento.' : pendente ? 'Conclua o questionário para criar seu cronograma.' : 'Você ainda não tem um cronograma.'}</p>
            ) : sessoes.length ? (
              <ul className="home-session-list">
                {sessoes.map(sessao => (
                  <li className="home-session" key={sessao.id}>
                    <time>{sessao.inicio}<span>–{sessao.fim}</span></time>
                    <div>
                      <p>{sessao.materia}</p>
                      <small>{sessao.tipo === 'revisao' ? 'Revisão' : sessao.tipo === 'atividade_fixa' ? 'Atividade fixa' : sessao.tipo === 'pausa' ? 'Pausa' : 'Estudo'}{sessao.status && <span className="home-status-inline"> · {sessao.status}</span>}</small>
                    </div>
                    {sessao.status && <span className="home-session-status" data-status={sessao.status}>{sessao.status}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="home-schedule-empty">{hoje?.mensagemDescanso ?? 'Nenhuma sessão programada para hoje.'}</p>}
            <Link className="home-schedule-more" href="/cronograma">
              {cronograma || planoDoDia?.nome ? 'Ver a semana' : 'Abrir cronograma'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </section>
    </div>
  );
}
