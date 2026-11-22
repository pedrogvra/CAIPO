'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import Image from 'next/image';
import FirstAccessContent from '@/components/auth/FirstAccessContent';
import { BlocoSkeleton, SkeletonConteudo } from '@/components/layout/Carregamento';

import type { ConversationResponse, EstadoAtual } from '@/services/caipo/types';
import { calcularPontuacao, DIAGNOSTICO_PERGUNTAS } from '@/services/caipo/diagnosticoInicial';
import { needsAreaQuestion } from '@/services/caipo/dadosIniciais';

type CaipoProgress = {
  usuario_id: string;
  ultima_pergunta_id: string | null;
  pontuacao_atual: number;
  concluido: boolean;
  respostas_json: EstadoAtual | null;
  updated_at: string;
};

const ETAPA_LABELS: Record<string, { stage: number; label: string }> = {
  apresentacao: { stage: 1, label: 'Boas-vindas' },
  dados_iniciais: { stage: 1, label: 'Dados iniciais' },
  diagnostico_inicial: { stage: 2, label: 'Diagnóstico inicial' },
  resultado_diagnostico: { stage: 3, label: 'Resultado do diagnóstico' },
  cronograma: { stage: 3, label: 'Preparação do cronograma' },
  rotina_diaria: { stage: 5, label: 'Rotina diária' },
  micro_feedback_diario: { stage: 6, label: 'Micro feedback' },
  macro_feedback_semanal: { stage: 7, label: 'Macro feedback' },
  feedback_pendente: { stage: 7, label: 'Feedback' },
  finalizado: { stage: 7, label: 'Finalizado' },
};

function getProgressPercentage(conversation: ConversationResponse | null, estadoAtual: EstadoAtual): number {
  if (!conversation) return 0;

  const dados = estadoAtual.dados_iniciais || {};
  const dadosConcluidos = Object.keys(dados).filter((key) => {
    if (key === 'area_dificuldade') return Array.isArray(dados.area_dificuldade) && dados.area_dificuldade.length > 0;
    return dados[key as keyof typeof dados] !== undefined && dados[key as keyof typeof dados] !== null && String(dados[key as keyof typeof dados]).length > 0;
  }).length;

  const diagnosticoRespondido = Object.keys(estadoAtual.diagnostico_inicial?.respostas || {}).length;

  switch (conversation.etapa) {
    case 'apresentacao':
      return 5;
    case 'dados_iniciais':
      return Math.min(35, 10 + dadosConcluidos * 8);
    case 'diagnostico_inicial':
      return Math.min(90, 35 + diagnosticoRespondido * 6);
    case 'resultado_diagnostico':
      return 90;
    case 'feedback_pendente':
      return 100;
    case 'finalizado':
      return 100;
    default:
      return 100;
  }
}

function normalizeAnswerValue(value: string | string[] | number | undefined) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.trim();
  return value;
}

function getCurrentDiagnosticoId(estadoAtual: EstadoAtual) {
  const answered = Object.keys(estadoAtual.diagnostico_inicial?.respostas || {}).length;
  return `q${answered + 1}`;
}

function updateEstadoAtualWithAnswer(
  conversation: ConversationResponse,
  value: string | string[] | number | undefined,
  estadoAtual: EstadoAtual,
): EstadoAtual {
  const nextState: EstadoAtual = { ...estadoAtual };

  if (conversation.campo_salvo === 'apresentacao') {
    return { ...nextState, apresentacao_concluida: true };
  }

  if (conversation.campo_salvo === 'criacao_cronograma') {
    return { ...nextState, criacao_cronograma: true };
  }

  if (conversation.campo_salvo === 'dados_iniciais') {
    const dados = { ...(nextState.dados_iniciais || {}) };
    if (!dados.serie) {
      dados.serie = normalizeAnswerValue(value) as string;
    } else if (!dados.desempenho_escolar) {
      dados.desempenho_escolar = normalizeAnswerValue(value) as string;
    } else if (needsAreaQuestion(dados.desempenho_escolar || '') && !dados.area_dificuldade) {
      dados.area_dificuldade = Array.isArray(value) ? value : [normalizeAnswerValue(value) as string];
    } else if (dados.serie === '3º ano' && !dados.objetivo) {
      dados.objetivo = normalizeAnswerValue(value) as string;
    }
    return { ...nextState, dados_iniciais: dados };
  }

  if (conversation.campo_salvo === 'diagnostico_inicial') {
    const diagnostico = { ...(nextState.diagnostico_inicial || { respostas: {} }) };
    diagnostico.respostas = { ...(diagnostico.respostas || {}) };
    const questionId = getCurrentDiagnosticoId(nextState);
    if (questionId && (typeof value === 'string' || Array.isArray(value))) {
      diagnostico.respostas[questionId] = value;
    }
    return { ...nextState, diagnostico_inicial: diagnostico };
  }

  if (conversation.campo_salvo === 'historico_rotina') {
    return nextState;
  }

  if (conversation.campo_salvo === 'rotina_diaria') {
    const rotina = { ...(nextState.rotina_diaria || {}) };
    if (!rotina.humor) {
      rotina.humor = normalizeAnswerValue(value) as string;
    } else if (rotina.humor === 'mais ou menos' && rotina.adaptar_rotina === undefined) {
      rotina.adaptar_rotina = normalizeAnswerValue(value) as string;
    } else if (rotina.humor === 'mal' && rotina.mal_ajuste === undefined) {
      rotina.mal_ajuste = normalizeAnswerValue(value) as string;
    } else if (!rotina.checklist) {
      rotina.checklist = Array.isArray(value) ? value : [normalizeAnswerValue(value) as string];
    } else if (!rotina.verificado) {
      rotina.verificado = true;
    }
    return { ...nextState, rotina_diaria: rotina };
  }

  if (conversation.campo_salvo === 'micro_feedback_diario') {
    const feedback = { ...(nextState.micro_feedback_diario || {}) };
    const questionId = `f${Object.keys(nextState.micro_feedback_diario || {}).filter((key) => key.startsWith('f')).length + 1}`;
    if (questionId) {
      feedback[questionId] = value;
    }
    return { ...nextState, micro_feedback_diario: feedback };
  }

  if (conversation.campo_salvo === 'macro_feedback_semanal') {
    const feedback = { ...(nextState.macro_feedback_semanal || {}) };
    const questionId = `m${Object.keys(nextState.macro_feedback_semanal || {}).filter((key) => key.startsWith('m')).length + 1}`;
    if (questionId) {
      feedback[questionId] = value;
    }
    return { ...nextState, macro_feedback_semanal: feedback };
  }

  return nextState;
}

export default function QuestionarioPage() {
  const router = useRouter();
  const { usuario, loading, setQuestionarioConcluido } = useAuth();
  const { notificarSucesso } = useNotificacao();

  const [conversation, setConversation] = useState<ConversationResponse | null>(null);
  const [estadoAtual, setEstadoAtual] = useState<EstadoAtual>({});
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [textInput, setTextInput] = useState('');
  const [numberInput, setNumberInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const progresso = Math.round(getProgressPercentage(conversation, estadoAtual));
  const etapaLabel = conversation ? ETAPA_LABELS[conversation.etapa]?.label ?? 'Em andamento' : 'Carregando';

  useEffect(() => {
    if (!loading && !usuario) {
      router.push('/login');
    }
  }, [usuario, loading, router]);

  const fetchConversation = async (estado: EstadoAtual) => {
    const response = await fetch('/api/caipo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado_atual: estado }),
    });

    if (!response.ok) {
      throw new Error('Não foi possível carregar a conversa.');
    }

    return response.json() as Promise<ConversationResponse>;
  };

  useEffect(() => {
    const loadProgress = async () => {
      try {
        const response = await fetch('/api/questionario/progresso');
        const data = await response.json();

        if (data.progresso) {
          const p = data.progresso as CaipoProgress;
          if (p.concluido) {
            router.push('/feedback');
            return;
          }
          const estado = p.respostas_json ?? {};
          setEstadoAtual(estado);
          const conversationData = await fetchConversation(estado);
          setConversation(conversationData);
        } else {
          const conversationData = await fetchConversation({});
          setConversation(conversationData);
        }
      } catch (err) {
        console.error('Erro ao carregar progresso ou conversa:', err);
        setApiError('Não foi possível carregar o questionário. Tente novamente.');
      } finally {
        setLoadingState(false);
      }
    };

    if (!loading && usuario && loadingState) {
      loadProgress();
    }
  }, [usuario, loading, loadingState, router]);

  const saveProgress = async (estado: EstadoAtual, concluido = false) => {
    const response = await fetch('/api/questionario/progresso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ultima_pergunta_id: null,
        pontuacao_atual: calcularPontuacao(estado.diagnostico_inicial?.respostas || {}),
        concluido,
        respostas_json: estado,
      }),
    });

    const data = await response.json().catch(() => null) as { success?: boolean } | null;
    if (!response.ok || data?.success !== true) {
      throw new Error('Não foi possível salvar o progresso.');
    }
  };

  const getAnswerValue = () => {
    if (!conversation) return undefined;
    if (conversation.tipo_input === 'nenhum') return undefined;
    if (conversation.tipo_input === 'numero') return numberInput;
    if (conversation.tipo_input === 'texto') return textInput.trim();
    if (conversation.tipo_input === 'multi_select') return selectedOptions;
    return selectedOptions[0] ?? undefined;
  };

  const canProceed = () => {
    if (!conversation) return false;
    if (conversation.tipo_input === 'nenhum') return true;
    if (conversation.tipo_input === 'numero') return numberInput.trim().length > 0;
    if (conversation.tipo_input === 'texto') return textInput.trim().length > 0;
    if (conversation.tipo_input === 'multi_select') return selectedOptions.length > 0;
    return selectedOptions.length === 1;
  };

  const handleResponder = async () => {
    if (!conversation) return;
    setSaving(true);
    setApiError(null);

    try {
      const answerValue = getAnswerValue();
      const { questionario_historico: historicoAtual = [], ...estadoAnterior } = estadoAtual;
      const nextState = updateEstadoAtualWithAnswer(conversation, answerValue, estadoAtual);
      if (nextState.salvo_para_depois) {
        delete nextState.salvo_para_depois;
      }
      nextState.questionario_historico = [
        ...historicoAtual,
        { estado: estadoAnterior, conversation, resposta: answerValue },
      ];
      const nextConversation = await fetchConversation(nextState);
      const concluded = nextConversation.etapa === 'feedback_pendente' || nextConversation.etapa === 'finalizado';

      await saveProgress(nextState, concluded);
      if (concluded) {
        setQuestionarioConcluido(true);
        notificarSucesso('Questionário concluído com sucesso!');
      }
      setEstadoAtual(nextState);
      setConversation(nextConversation);
      setSelectedOptions([]);
      setTextInput('');
      setNumberInput('');
    } catch (err) {
      console.error('Erro ao avançar no questionário:', err);
      setApiError('Não foi possível avançar no questionário. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleSalvarDepois = async () => {
    setSaving(true);
    setApiError(null);

    try {
      await saveProgress({ ...estadoAtual, salvo_para_depois: true });
      setQuestionarioConcluido(false);
      notificarSucesso('Progresso salvo com sucesso!');
      router.push('/dashboard');
    } catch (err) {
      console.error('Erro ao salvar para continuar depois:', err);
      setApiError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleVoltarPergunta = async () => {
    if (!conversation) return;

    const historico = estadoAtual.questionario_historico || [];
    const passoAnterior = historico[historico.length - 1];
    if (passoAnterior) {
      const nextState: EstadoAtual = {
        ...passoAnterior.estado,
        questionario_historico: historico.slice(0, -1),
      };
      delete nextState.salvo_para_depois;

      setSaving(true);
      setApiError(null);
      try {
        await saveProgress(nextState);
        setEstadoAtual(nextState);
        setConversation(passoAnterior.conversation);
        const resposta = passoAnterior.resposta;
        setSelectedOptions(Array.isArray(resposta) ? resposta : typeof resposta === 'string' ? [resposta] : []);
        setTextInput(passoAnterior.conversation.tipo_input === 'texto' && typeof resposta === 'string' ? resposta : '');
        setNumberInput(passoAnterior.conversation.tipo_input === 'numero' && resposta !== undefined ? String(resposta) : '');
      } catch (err) {
        console.error('Erro ao voltar no questionário:', err);
        setApiError('Não foi possível voltar à pergunta anterior. Tente novamente.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (conversation.etapa !== 'diagnostico_inicial') return;
    const respostas = estadoAtual.diagnostico_inicial?.respostas || {};
    const quantidadeRespondida = Object.keys(respostas).length;
    if (quantidadeRespondida === 0) return;

    const perguntaAnteriorId = `q${quantidadeRespondida}`;
    const respostaAnterior = respostas[perguntaAnteriorId];
    const nextState: EstadoAtual = { ...estadoAtual };
    nextState.diagnostico_inicial = {
      ...estadoAtual.diagnostico_inicial,
      respostas: { ...respostas },
    };
    delete nextState.diagnostico_inicial.respostas?.[perguntaAnteriorId];

    setSaving(true);
    setApiError(null);
    try {
      const nextConversation = await fetchConversation(nextState);
      await saveProgress(nextState);
      setEstadoAtual(nextState);
      setConversation(nextConversation);
      setSelectedOptions(Array.isArray(respostaAnterior) ? respostaAnterior : respostaAnterior ? [respostaAnterior] : []);
      setTextInput('');
      setNumberInput('');
    } catch (err) {
      console.error('Erro ao voltar no questionário:', err);
      setApiError('Não foi possível voltar à pergunta anterior. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !usuario || loadingState || !conversation) {
    const loadingProgress = loading || !usuario || loadingState;
    return (
      <FirstAccessContent title="Questionário inicial">
        <div className="first-access-card">
          {loadingProgress ? <SkeletonConteudo label="Carregando questionário">
            <BlocoSkeleton largura="76%" altura="24px" />
            <BlocoSkeleton altura="44px" />
            <BlocoSkeleton altura="44px" />
          </SkeletonConteudo> : <p role="alert">{apiError ?? 'Não foi possível iniciar a conversa.'}</p>}
        </div>
      </FirstAccessContent>
    );
  }

  const isSingle = conversation.tipo_input === 'single_select' || conversation.tipo_input === 'escala';
  const hasOptions = isSingle || conversation.tipo_input === 'multi_select';
  const feedbackPending = conversation.etapa === 'feedback_pendente' || conversation.etapa === 'finalizado';
  const lastQuestion = conversation.etapa === 'diagnostico_inicial'
    && Object.keys(estadoAtual.diagnostico_inicial?.respostas || {}).length === DIAGNOSTICO_PERGUNTAS.length - 1;
  const stage = lastQuestion ? 'Última pergunta' : etapaLabel;
  const canGoBack = Boolean(estadoAtual.questionario_historico?.length)
    || (conversation.etapa === 'diagnostico_inicial'
      && Object.keys(estadoAtual.diagnostico_inicial?.respostas || {}).length > 0);

  const selectOption = (option: string) => {
    setSelectedOptions((selection) => {
      if (isSingle) return [option];
      return selection.includes(option) ? selection.filter((value) => value !== option) : [...selection, option];
    });
  };

  return (
    <FirstAccessContent title="Questionário inicial" stage={stage}>
      <div className="first-access-card first-access-card--question" aria-busy={saving}>
        <div
          className="first-access-progress"
          role="progressbar"
          aria-label="Progresso do questionário"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progresso}
          aria-valuetext={`${progresso}% concluído`}
        >
          <span style={{ width: `${progresso}%` }} />
        </div>
        <Image className="first-access-mascot" src="/auth/questionnaire-caipo.svg" alt="" width={164.034} height={186.472} loading="eager" />
        <div className="first-access-body">
          <p className="first-access-kicker">{stage}</p>
          <h2 key={conversation.mensagem} id="first-access-question" className="first-access-question caipo-content-in">{conversation.mensagem}</h2>

          {hasOptions && conversation.opcoes && (
            <div className="first-access-choices" role={isSingle ? 'radiogroup' : 'group'} aria-labelledby="first-access-question">
              {conversation.opcoes.map((option) => {
                const selected = selectedOptions.includes(option);
                return (
                  <label key={option} className="first-access-answer" data-multiple={!isSingle || undefined}>
                    <input
                      type={isSingle ? 'radio' : 'checkbox'}
                      name="questionario-opcao"
                      checked={selected}
                      onChange={() => selectOption(option)}
                      disabled={saving}
                    />
                    <span className="first-access-answer-indicator" aria-hidden="true">
                      <Image src={selected ? '/auth/questionnaire-radio-checked.svg' : '/auth/questionnaire-radio.svg'} alt="" width={18} height={18} />
                      {selected && <Image className="first-access-answer-check" src="/auth/questionnaire-radio-check.svg" alt="" width={14} height={14} />}
                    </span>
                    {option}
                  </label>
                );
              })}
            </div>
          )}

          {conversation.tipo_input === 'texto' && (
            <textarea
              className="first-access-field"
              aria-labelledby="first-access-question"
              value={textInput}
              onChange={(event) => setTextInput(event.target.value)}
              rows={4}
              placeholder="Digite sua resposta"
            />
          )}

          {conversation.tipo_input === 'numero' && (
            <input
              type="number"
              className="first-access-field"
              aria-labelledby="first-access-question"
              value={numberInput}
              onChange={(event) => setNumberInput(event.target.value)}
              placeholder="Digite um número"
              min="1"
              max="20"
            />
          )}

          {conversation.tipo_input === 'multi_select' && (
            <p className="first-access-hint">Selecione todas as opções que se aplicam.</p>
          )}
          {apiError && <p className="first-access-error" role="alert">{apiError}</p>}

          <div className="first-access-actions">
            {canGoBack && (
              <button type="button" className="first-access-link first-access-link--previous" onClick={handleVoltarPergunta} disabled={saving}>
                Voltar à pergunta anterior
              </button>
            )}
            <button
              type="button"
              className="first-access-action first-access-action--next"
              onClick={() => {
                if (feedbackPending) router.push('/feedback');
                else void handleResponder();
              }}
              disabled={saving || !canProceed()}
            >
              {saving ? 'Salvando...' : feedbackPending || lastQuestion ? 'Ver meu perfil' : 'Próxima'}
            </button>
            {!feedbackPending && (
              <button type="button" className="first-access-link first-access-link--save" onClick={handleSalvarDepois} disabled={saving}>
                Salvar e sair
              </button>
            )}
          </div>
        </div>
      </div>
    </FirstAccessContent>
  );
}
