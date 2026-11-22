'use client';

import { useState, useEffect, useRef, useCallback, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import CronogramaWizard from '@/components/cronograma/CronogramaWizard';
import ExportarCronogramaPdf from '@/components/cronograma/ExportarCronogramaPdf';
import { Spinner } from '@/components/layout/Carregamento';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import { CRONOGRAMA_TUTORIAL, MATERIAS_TUTORIAL } from '@/lib/tutorial-exemplos';
import Image from 'next/image';
import type { CronogramaCompleto, Materia } from '@/types/cronograma';
import { DIAS_SEMANA } from '@/lib/cronograma-dia';
import { chaveMateria } from '@/lib/cronograma-form';
import { chaveEstudo, dataLocalIso, type CronogramaSemana, type ItemEstudoDia } from '@/lib/cronograma-acompanhamento';
import { useDataLocal } from '@/hooks/useDataLocal';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import dialogStyles from '@/components/cronograma/StudyDialog.module.css';
import styles from './cronograma.module.css';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PERIODOS = ['Manhã', 'Tarde', 'Noite'];
const formatarDia = (data: Date) => data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });

function semanaDe(data: Date) {
  const segunda = new Date(data);
  segunda.setDate(segunda.getDate() - (segunda.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, indice) => {
    const dia = new Date(segunda);
    dia.setDate(dia.getDate() + indice);
    return dia;
  });
}

export default function CronogramaPage() {
  const router = useRouter();
  const { usuario, loading, questionarioStatus, refreshQuestionario } = useAuth();
  const { notificarSucesso } = useNotificacao();
  const passoTutorial = useTutorialCaipo()?.demonstracao;
  const usarExemplo = passoTutorial === 'criar' || passoTutorial === 'pdf';
  const [cronogramaReal, setCronograma] = useState<CronogramaCompleto | null>(null);
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [mostrando, setMostrando] = useState(false);
  const [confirmandoNovo, setConfirmandoNovo] = useState(false);
  const [modoWizard, setModoWizard] = useState<'novo' | 'editar'>('novo');
  const [etapaTutorial, setEtapaTutorial] = useState<1 | 2 | 3 | 4 | null>(null);
  const [loadingReal, setLoadingData] = useState(true);
  const [erroReal, setErroCarregamento] = useState('');
  const cronograma = usarExemplo ? CRONOGRAMA_TUTORIAL : cronogramaReal;
  const loadingData = !usarExemplo && loadingReal;
  const erroCarregamento = usarExemplo ? '' : erroReal;
  const [acompanhamento, setAcompanhamento] = useState<{ planoId: string; dias: Record<string, ItemEstudoDia[]> } | null>(null);
  const confirmarRef = useRef<HTMLDialogElement>(null);
  const consultaCronograma = useRef<AbortController | null>(null);
  const usuarioId = usuario?.id;
  const dataLocal = useDataLocal();
  const hoje = dataLocal ? dataLocalIso(dataLocal) : null;
  const dias = dataLocal ? semanaDe(dataLocal) : [];
  const primeiroDia = dias[0];
  const ultimoDia = dias[6];
  const semana = primeiroDia && ultimoDia ? (primeiroDia.getMonth() === ultimoDia.getMonth()
    ? 'Semana de ' + primeiroDia.getDate() + ' a ' + formatarDia(ultimoDia)
    : 'Semana de ' + formatarDia(primeiroDia) + ' a ' + formatarDia(ultimoDia)) : '';

  useEffect(() => {
    if (!loading && !usuario) router.push('/login');
  }, [usuario, loading, router]);

  useEffect(() => {
    const dialog = confirmarRef.current;
    if (confirmandoNovo && !dialog?.open) dialog?.showModal();
    if (!confirmandoNovo && dialog?.open) dialog.close();
  }, [confirmandoNovo]);

  useEffect(() => {
    if (!cronogramaReal || !hoje || passoTutorial) return;
    const controller = new AbortController();
    const datas = semanaDe(new Date(hoje + 'T12:00:00')).map(dataLocalIso);

    async function carregarSemana(planoId: string) {
      try {
        const response = await fetch('/api/cronograma/dia?data=' + datas[0] + '&dias=7', { signal: controller.signal });
        if (!response.ok) return;
        const semana: CronogramaSemana = await response.json();
        if (controller.signal.aborted || semana.cronograma_id !== planoId || !semana.dias) return;
        const dias = Object.fromEntries(datas.map(data => {
          const dia = semana.dias[data];
          return [data, dia?.data === data && Array.isArray(dia.itens) ? dia.itens : []];
        }));
        setAcompanhamento({ planoId, dias });
      } catch { /* Keep rendering the saved plan when progress is unavailable. */ }
    }

    void carregarSemana(cronogramaReal.id);
    return () => controller.abort();
  }, [cronogramaReal, hoje, passoTutorial]);

  const loadCronograma = useCallback(async () => {
    if (!usuarioId) return;
    consultaCronograma.current?.abort();
    const controller = new AbortController();
    consultaCronograma.current = controller;
    const { signal } = controller;
    setLoadingData(true);
    setErroCarregamento('');
    try {
      const [cResponse, mResponse] = await Promise.all([
        fetch('/api/cronograma', { signal }),
        fetch('/api/materias', { signal }),
      ]);
      if (!cResponse.ok || !mResponse.ok) throw new Error('Não foi possível carregar seu cronograma e suas matérias.');
      const [cRes, mRes] = await Promise.all([cResponse.json(), mResponse.json()]);
      if (signal.aborted) return;
      if (cRes.error || mRes.error || !Array.isArray(mRes.materias)) throw new Error('Não foi possível carregar seu cronograma e suas matérias.');
      setCronograma(cRes.cronograma ?? null);
      setMaterias(mRes.materias);
    } catch {
      if (!signal.aborted) setErroCarregamento('Não foi possível carregar seu cronograma e suas matérias. Tente novamente.');
    } finally {
      if (!signal.aborted) setLoadingData(false);
      if (consultaCronograma.current === controller) consultaCronograma.current = null;
    }
  }, [usuarioId]);

  useEffect(() => {
    if (questionarioStatus !== 'concluido' || passoTutorial) return;
    let cancelado = false;
    void Promise.resolve().then(() => { if (!cancelado) void loadCronograma(); });
    return () => {
      cancelado = true;
      consultaCronograma.current?.abort();
    };
  }, [loadCronograma, questionarioStatus, passoTutorial]);

  useEffect(() => {
    if (!usuario?.id || questionarioStatus !== 'concluido') return;
    const comando = (event: Event) => {
      const detail = (event as CustomEvent<{ acao?: string; etapa?: number }>).detail;
      if (!detail || typeof detail !== 'object') return;
      if (detail.acao === 'fechar-cronograma') { setEtapaTutorial(null);return; }
      if (detail.acao !== 'abrir-cronograma' || mostrando || confirmandoNovo) return;
      const { etapa } = detail;
      if (etapa === 1 || etapa === 2 || etapa === 3 || etapa === 4) setEtapaTutorial(etapa);
    };
    window.addEventListener('caipo:tutorial-comando', comando);
    return () => window.removeEventListener('caipo:tutorial-comando', comando);
  }, [usuario?.id, questionarioStatus, mostrando, confirmandoNovo]);

  if (loading || !usuario || questionarioStatus === 'loading') {
    return <Spinner label="Consultando cronograma" className="caipo-spinner-page" />;
  }

  if (questionarioStatus === 'erro') return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div role="alert" style={{ color: 'var(--caipo-text, #111e46)', textAlign: 'center' }}>
        <p>Não foi possível verificar se você concluiu o questionário.</p>
        <button onClick={() => void refreshQuestionario()} style={{ marginTop: 16, padding: '12px 20px', border: 0, borderRadius: 10, background: '#FFDE68', color: '#091541', fontWeight: 600, cursor: 'pointer' }}>Tentar novamente</button>
      </div>
    </div>
  );

  if (questionarioStatus === 'pendente') return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div style={{ width: '100%', maxWidth: 440, padding: 28, borderRadius: 20, background: 'linear-gradient(156deg, #2864B8 0%, #173B78 100%)', color: 'white', textAlign: 'center', boxShadow: '6px 6px 10.6px rgba(0,0,0,0.25)' }}>
        <h1 style={{ color: '#FFDE68', fontSize: 26, fontWeight: 600, marginBottom: 16 }}>Questionário necessário</h1>
        <p style={{ fontWeight: 600, lineHeight: '24px', marginBottom: 24 }}>Responda ao questionário para criar seu cronograma.</p>
        <button onClick={() => router.push('/questionario')} style={{ padding: '14px 28px', border: 0, borderRadius: 10, background: '#FFDE68', color: '#091541', fontWeight: 600, cursor: 'pointer' }}>Ir para Questionário</button>
      </div>
    </div>
  );

  const diasDaSemana = dias.map(dia => {
    const data = dataLocalIso(dia);
    const acompanhados = acompanhamento && acompanhamento.planoId === cronograma?.id ? acompanhamento.dias[data] ?? [] : [];
    const sessoes = (cronograma?.sessoes ?? []).filter(sessao => sessao.dia_semana === dia.getDay())
      .flatMap(sessao => {
        const progresso = acompanhados.find(item => item.sessao_id === sessao.id && item.data_original === data);
        if (progresso && !progresso.disponivel) return [];
        return [{ id: sessao.id + ':' + data, materia: sessao.materia, hora: (progresso?.horario_inicio ?? sessao.horario_inicio).slice(0, 5), tipo: sessao.tipo, status: progresso?.status }];
      });
    for (const item of acompanhados) {
      if (item.disponivel && !sessoes.some(sessao => sessao.id === chaveEstudo(item))) {
        sessoes.push({ id: chaveEstudo(item), materia: item.materia, hora: item.horario_inicio.slice(0, 5), tipo: item.tipo, status: item.status });
      }
    }
    return {
      data, numero: dia.getDate(), abreviado: DIAS[dia.getDay()], nome: DIAS_SEMANA[dia.getDay()].split('-')[0],
      sessoes: sessoes.sort((a, b) => a.hora.localeCompare(b.hora)),
    };
  });

  const proximaSessao = diasDaSemana.find(dia => dia.data === hoje)?.sessoes.find(sessao =>
    sessao.tipo !== 'atividade_fixa' && sessao.status !== 'concluido' && sessao.status !== 'em_andamento',
  );
  const coresMaterias = new Map((usarExemplo ? MATERIAS_TUTORIAL : materias)
    .filter(materia => /^#[0-9a-f]{6}$/i.test(materia.cor))
    .map(materia => [chaveMateria(materia.nome), materia.cor]));

  const corSessao = (sessao: (typeof diasDaSemana)[number]['sessoes'][number]): CSSProperties | undefined => {
    if (sessao.tipo === 'atividade_fixa' || sessao.tipo === 'pausa') return;
    const cor = coresMaterias.get(chaveMateria(sessao.materia));
    return cor ? { '--schedule-subject-color': cor } as CSSProperties : undefined;
  };

  const statusSessao = (sessao: (typeof diasDaSemana)[number]['sessoes'][number], data: string) => {
    if (sessao.tipo === 'atividade_fixa') return 'Atividade fixa';
    if (sessao.status === 'concluido') return 'Concluída';
    if (sessao.status === 'em_andamento') return 'Em foco';
    if (sessao.status === 'reagendado') return 'Reagendada';
    return data === hoje && sessao === proximaSessao ? 'A seguir' : 'Planejada';
  };

  const iniciarWizard = (modo: 'novo' | 'editar') => {
    setModoWizard(modo);
    setMostrando(true);
  };

  if (mostrando || etapaTutorial !== null) {
    return (
      <div className={styles.page}>
        {etapaTutorial !== null ? (
          <CronogramaWizard
            key="tutorial"
            integrado
            modoTutorial
            etapaTutorial={etapaTutorial}
            onEtapaTutorialChange={setEtapaTutorial}
            onClose={() => setEtapaTutorial(null)}
            onSuccess={() => setEtapaTutorial(null)}
          />
        ) : (
          <CronogramaWizard
            key="cronograma"
            integrado
            onClose={() => setMostrando(false)}
            cronogramaInicial={modoWizard === 'editar' ? cronograma : null}
            materiasDisponiveis={materias}
            onSuccess={() => {
              setMostrando(false);
              notificarSucesso(modoWizard === 'editar' ? 'Cronograma atualizado com sucesso!' : 'Cronograma criado com sucesso!');
              void loadCronograma();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className={styles.page} inert={passoTutorial === 'pdf'}>
      <section className={styles.panel} aria-labelledby="cronograma-titulo" data-tutorial="cronograma-conteudo">
        <header className={styles.heading}>
          <div>
            <h1 id="cronograma-titulo">Cronograma</h1>
            <p>{usarExemplo ? 'Cronograma de exemplo' : cronograma ? semana : 'Reserve tempo para cada matéria ao longo da semana.'}</p>
          </div>
          {cronograma && (
            <div className={styles.actions} data-tutorial="cronograma-acoes" role="group" aria-label="Ações do cronograma" inert={usarExemplo}>
              <button type="button" className={styles.primary} disabled={loadingData || Boolean(erroCarregamento)} onClick={() => iniciarWizard('editar')}>Editar cronograma</button>
              <ExportarCronogramaPdf cronograma={cronograma} materias={usarExemplo ? MATERIAS_TUTORIAL : materias} />
            </div>
          )}
        </header>

        {loadingData ? <Spinner label="Consultando cronograma" className="caipo-spinner-page" />
          : erroCarregamento ? (
            <div className={styles.state} role="alert">
              <p>{erroCarregamento}</p>
              <button className={styles.primary} type="button" onClick={() => void loadCronograma()}>Tentar novamente</button>
            </div>
          ) : cronograma ? (
            <>
              <div className={`${styles.calendar} caipo-content-in`}>
                <div className={styles.weekGrid} tabIndex={0} aria-label="Cronograma semanal">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col"><span className="sr-only">Período</span></th>
                        {diasDaSemana.map(dia => <th key={dia.data} scope="col" data-today={dia.data === hoje}>{dia.abreviado} · {dia.numero}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {PERIODOS.map((periodo, indice) => (
                        <tr key={periodo}>
                          <th scope="row">{periodo}</th>
                          {diasDaSemana.map(dia => (
                            <td key={dia.data} data-today={dia.data === hoje}>
                              {dia.sessoes.filter(sessao => {
                                const hora = Number(sessao.hora.split(':')[0]);
                                return hora < 12 ? indice === 0 : hora < 18 ? indice === 1 : indice === 2;
                              }).map(sessao => (
                                <div key={sessao.id} className={styles.block} style={corSessao(sessao)} data-status={statusSessao(sessao, dia.data)}>
                                  <small>{sessao.hora}</small>
                                  <strong>{sessao.materia}</strong>
                                  <span>{statusSessao(sessao, dia.data)}</span>
                                </div>
                              ))}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className={styles.compactWeek}>
                  <nav className={styles.dates} aria-label="Dias da semana">
                    {diasDaSemana.map(dia => (
                      <button key={dia.data} type="button" aria-label={dia.nome + ', ' + dia.numero} aria-current={dia.data === hoje ? 'date' : undefined} onClick={() => document.getElementById('dia-' + dia.data)?.focus()}>
                        <span>{dia.abreviado}</span><strong>{dia.numero}</strong>
                      </button>
                    ))}
                  </nav>
                  <div className={styles.cards}>
                    {diasDaSemana.map(dia => (
                      <article className={styles.dayCard} key={dia.data} id={'dia-' + dia.data} tabIndex={-1}>
                        <h2>{dia.nome}, {dia.numero}{dia.data === hoje && <span>Hoje</span>}</h2>
                        {dia.sessoes.length ? (
                          <ul>
                            {dia.sessoes.map(sessao => (
                              <li key={sessao.id} style={corSessao(sessao)}>
                                <time>{sessao.hora}</time>
                                <div><strong>{sessao.materia}</strong><p>{statusSessao(sessao, dia.data)}</p></div>
                              </li>
                            ))}
                          </ul>
                        ) : <p>Sem sessões planejadas.</p>}
                      </article>
                    ))}
                  </div>
                </div>
                <p className={styles.calendarFooter}>Horário de Brasília</p>
              </div>
            </>
          ) : (
            <div className={`${styles.empty} caipo-content-in`}>
              <Image className={styles.desktopMascot} src="/auth/animations/originals/Caipo%20piscando.svg" alt="" width={125} height={142} unoptimized />
              <Image className={styles.compactMascot} src="/auth/animations/originals/Caipo%20logo%201.svg" alt="" width={70} height={80} unoptimized />
              <h2>Seu cronograma começa aqui</h2>
              <p>Escolha os dias livres, as matérias e o tempo para cada bloco.</p>
              <button className={styles.primary} type="button" data-tutorial="cronograma-criar" onClick={() => iniciarWizard('novo')}>Montar cronograma</button>
            </div>
          )}
      </section>
      {cronograma && !loadingData && !erroCarregamento && (
        <div className={styles.planLinks}>
          <button type="button" disabled={usarExemplo} onClick={() => router.push('/pomodoro?cronograma=hoje')}>Estudar o cronograma de hoje</button>
          <button type="button" disabled={loadingData || Boolean(erroCarregamento)} data-tutorial="cronograma-criar" onClick={usarExemplo ? undefined : () => setConfirmandoNovo(true)}>Criar outro cronograma</button>
        </div>
      )}

      <dialog ref={confirmarRef} className={dialogStyles.dialog} aria-labelledby="substituir-cronograma" onCancel={event => { event.preventDefault(); setConfirmandoNovo(false); }}>
        <header className={dialogStyles.heading}>
          <h2 id="substituir-cronograma">Substituir cronograma?</h2>
          <button className={dialogStyles.close} type="button" aria-label="Fechar confirmação" onClick={() => setConfirmandoNovo(false)} />
        </header>
        <p className={dialogStyles.description}>Ao salvar o novo plano, o cronograma anterior e as matérias que você não selecionar serão removidos. As sessões, o progresso e o histórico do Pomodoro serão preservados.</p>
        <div className={dialogStyles.actions}>
          <button type="button" className={dialogStyles.secondary} onClick={() => setConfirmandoNovo(false)}>Voltar</button>
          <button type="button" className={dialogStyles.primary} onClick={() => { setConfirmandoNovo(false); iniciarWizard('novo'); }}>Substituir cronograma</button>
        </div>
      </dialog>
    </div>
  );
}
