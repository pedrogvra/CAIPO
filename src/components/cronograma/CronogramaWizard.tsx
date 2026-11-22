'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { gerarCronograma } from '@/services/algoritmos/gerarCronograma';
import { horarioValido as isValidTime24, chaveMateria, validarDisponibilidade, validarAtividades, recuperarMateriasCronograma } from '@/lib/cronograma-form';
import type { CronogramaCompleto, Materia } from '@/types/cronograma';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
  cronogramaInicial?: CronogramaCompleto | null;
  materiasDisponiveis?: Materia[];
  modoTutorial?: boolean;
  integrado?: boolean;
  etapaTutorial?: 1 | 2 | 3 | 4;
  onEtapaTutorialChange?: (etapa: 1 | 2 | 3 | 4) => void;
}

interface AtividadeFixa {
  nome: string;
  dias_semana: number[];
  horario_inicio: string;
  horario_fim: string;
}

type Confirmacao = {
  titulo: string;
  mensagem: string;
  rotulo: string;
  aplicar: () => void;
};

const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];
const PRIORIDADES = [
  [5, 'Baixa'], [10, 'Média'], [15, 'Alta'], [20, 'Muito alta'], [25, 'Máxima'],
] as const;
const ETAPAS = ['Disponibilidade', 'Atividades fixas', 'Matérias', 'Preferências'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_COMPLETOS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const CORES_MATERIAS = ['#1E55A8', '#5395CF', '#0C3067', '#091541', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6'];
const MATERIAS_SUGERIDAS = ['Matemática', 'Português', 'História', 'Geografia', 'Física', 'Química', 'Biologia', 'Inglês'];
const LIMITE_CARACTERES_NOME = 50;

function TimeInput24({
  value,
  onChange,
  style,
  className,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  style: React.CSSProperties;
  className?: string;
  label: string;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const relogio = useRef<HTMLButtonElement>(null);
  const fecharSeletor = () => {
    setPickerOpen(false);
    relogio.current?.focus();
  };
  const [hour = '00', minute = '00'] = isValidTime24(value) ? value.split(':') : [];
  const selectStyle: React.CSSProperties = {
    ...style,
    minWidth: 0,
    width: '100%',
    padding: '8px 10px',
  };

  return (
    <div style={{ position: 'relative', width: '100%' }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPickerOpen(false);
      }}
      onKeyDown={event => {
        if (pickerOpen && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          fecharSeletor();
        }
      }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          className={className}
          type="text"
          inputMode="text"
          placeholder="HH:mm"
          maxLength={5}
          pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
          aria-label={label}
          autoComplete="off"
          value={value}
          onChange={event => onChange(event.target.value)}
          style={{ ...style, width: '100%', paddingRight: 44 }}
        />
        <button
          ref={relogio}
          type="button"
          aria-label={`Escolher ${label.toLowerCase()} pelo relógio`}
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(open => !open)}
          style={{
            position: 'absolute',
            right: 6,
            display: 'grid',
            placeItems: 'center',
            width: 32,
            height: 32,
            padding: 0,
            color: '#FFDE68',
            background: 'transparent',
            border: 0,
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </button>
      </div>
      {pickerOpen && (
        <div
          className="cronograma-time-picker"
          role="group"
          aria-label={`Seletor de horário de ${label.toLowerCase()}`}
          style={{
            position: 'absolute',
            zIndex: 20,
            top: 'calc(100% + 6px)',
            right: 0,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            width: 'min(100%, 240px)',
            padding: 12,
            background: '#0C3067',
            border: '1px solid rgba(255,255,255,0.25)',
            borderRadius: 10,
            boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
          }}
        >
          <label className="cronograma-time-option" style={{ color: 'white', fontSize: 12 }}>
            Hora
            <select
              aria-label="Hora"
              value={hour}
              onChange={event => onChange(`${event.target.value}:${minute}`)}
              style={selectStyle}
            >
              {Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0')).map(item => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="cronograma-time-option" style={{ color: 'white', fontSize: 12 }}>
            Minuto
            <select
              aria-label="Minuto"
              value={minute}
              onChange={event => onChange(`${hour}:${event.target.value}`)}
              style={selectStyle}
            >
              {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')).map(item => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={fecharSeletor}
            style={{
              gridColumn: '1 / -1',
              padding: '7px 10px',
              color: '#091541',
              background: '#FFDE68',
              border: 0,
              borderRadius: 6,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Concluir
          </button>
        </div>
      )}
    </div>
  );
}

const ATIVIDADES_SUGERIDAS: Record<string, string[]> = {
  'Refeição': ['Café da manhã', 'Almoço', 'Café da tarde', 'Jantar'],
  'Aula / Escola': ['Aula de Inglês', 'Aula de Matemática', 'Aula de História', 'Aula de Português'],
  'Esporte / Treino': ['Treino de Academia', 'Treino de Futebol', 'Yoga', 'Corrida'],
  'Transporte / Deslocamento': ['Deslocamento para a escola'],
  'Lazer / Pessoal': ['Tempo livre', 'Lazer', 'Descanso'],
  'Outro': [],
};

const NOMES_DE_ATIVIDADES = Object.values(ATIVIDADES_SUGERIDAS).flat();
const normalizarBusca = (nome: string) => chaveMateria(nome).normalize('NFD').replace(/\p{Diacritic}/gu, '');

function CampoComSugestoes({ value, onChange, label, placeholder, tituloLista, opcoes, className = '', inputRef }: {
  value: string;
  onChange: (nome: string) => void;
  label: string;
  placeholder: string;
  tituloLista: string;
  opcoes: readonly string[];
  className?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const localRef = useRef<HTMLInputElement>(null);
  const campo = inputRef ?? localRef;
  const [modo, setModo] = useState<'todas' | 'filtradas' | null>(null);
  const [ativo, setAtivo] = useState(-1);
  const busca = modo === 'filtradas' ? normalizarBusca(value) : '';
  const sugestoes = busca ? opcoes.filter(nome => normalizarBusca(nome).includes(busca)) : opcoes;
  const visivel = modo !== null && sugestoes.length > 0;
  const listaId = id + '-sugestoes';
  const fechar = () => {
    setModo(null);
    setAtivo(-1);
  };
  const selecionar = (nome: string) => {
    onChange(nome);
    fechar();
    campo.current?.focus();
  };

  return (
    <div className={`cronograma-integrado-campo ${className}`}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) fechar();
      }}>
      <label htmlFor={id}>{label}</label>
      <div className="cronograma-sugestoes-campo">
        <input id={id} ref={campo} role="combobox" type="text" autoComplete="off" placeholder={placeholder}
          maxLength={LIMITE_CARACTERES_NOME} value={value} aria-autocomplete="list" aria-expanded={visivel}
          aria-controls={visivel ? listaId : undefined} aria-activedescendant={visivel && sugestoes[ativo] ? listaId + '-' + ativo : undefined}
          onClick={() => { if (!modo) setModo('filtradas'); }}
          onChange={event => {
            onChange(event.target.value);
            setModo('filtradas');
            setAtivo(-1);
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && modo) {
              event.preventDefault();
              fechar();
            } else if (event.key === 'Enter' && visivel && sugestoes[ativo]) {
              event.preventDefault();
              selecionar(sugestoes[ativo]);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              if (!sugestoes.length) return;
              event.preventDefault();
              if (!modo) setModo('todas');
              const total = sugestoes.length;
              const proximo = !visivel || ativo < 0 ? (event.key === 'ArrowDown' ? 0 : total - 1)
                : (ativo + (event.key === 'ArrowDown' ? 1 : -1) + total) % total;
              setAtivo(proximo);
              requestAnimationFrame(() => document.getElementById(listaId + '-' + proximo)?.scrollIntoView({ block: 'nearest' }));
            }
          }} />
        <button type="button" className="cronograma-sugestoes-toggle" aria-label={tituloLista}
          aria-expanded={visivel} aria-controls={visivel ? listaId : undefined}
          onClick={() => {
            setAtivo(-1);
            setModo(visivel || modo === 'todas' ? null : 'todas');
            campo.current?.focus();
          }}>
          <span aria-hidden="true" />
        </button>
        {visivel && (
          <ul id={listaId} role="listbox" aria-label={tituloLista} className="cronograma-sugestoes-lista">
            {sugestoes.map((nome, indice) => (
              <li key={nome} id={listaId + '-' + indice} role="option" aria-selected={indice === ativo}
                onMouseDown={event => event.preventDefault()} onClick={() => selecionar(nome)}>{nome}</li>
            ))}
          </ul>
        )}
        {modo === 'todas' && !visivel && <div className="cronograma-sugestoes-lista cronograma-sugestoes-vazio" role="status">Nenhuma sugestão disponível.</div>}
      </div>
    </div>
  );
}

function PrioridadeMateria({ materia, onChange }: { materia: Materia; onChange: (peso: number) => void }) {
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [aberta, setAberta] = useState(false);
  const peso = materia.peso_prioridade;
  const rotulo = PRIORIDADES.find(([valor]) => valor === peso)?.[1];
  const opcoes = rotulo ? PRIORIDADES : [[peso, String(peso)] as const, ...PRIORIDADES];
  const nome = `Prioridade de ${materia.nome}`;

  useEffect(() => {
    if (aberta) lista.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
  }, [aberta]);

  const fechar = () => {
    setAberta(false);
    botao.current?.focus();
  };

  return (
    <div className="cronograma-prioridade-campo" data-tutorial="wizard-pesos" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setAberta(false);
    }}>
      <button type="button" ref={botao} className="cronograma-integrado-prioridade"
        aria-label={`${nome}: ${rotulo ?? peso}`} aria-haspopup="listbox" aria-expanded={aberta} aria-controls={aberta ? id : undefined}
        onMouseDown={event => { if (aberta) event.preventDefault(); }}
        onClick={() => { if (aberta) fechar(); else setAberta(true); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setAberta(true);
          }
        }}>{rotulo ?? peso}</button>
      {aberta && (
        <div id={id} ref={lista} role="listbox" aria-label={nome} className="cronograma-prioridade-opcoes" onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            fechar();
            return;
          }
          const botoes = Array.from(event.currentTarget.querySelectorAll('button'));
          const atual = botoes.indexOf(event.target as HTMLButtonElement);
          const destinos: Record<string, number> = {
            ArrowUp: Math.max(0, atual - 1),
            ArrowDown: Math.min(botoes.length - 1, atual + 1),
            Home: 0,
            End: botoes.length - 1,
          };
          const destino = destinos[event.key];
          if (destino === undefined) return;
          event.preventDefault();
          botoes[destino]?.focus();
        }}>
          {opcoes.map(([valor, texto]) => (
            <button type="button" key={valor} role="option" aria-selected={valor === peso} tabIndex={-1}
              onMouseDown={event => event.preventDefault()} onClick={() => {
              onChange(valor);
              fechar();
            }}>{texto}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CronogramaWizard({
  onClose,
  onSuccess,
  cronogramaInicial = null,
  materiasDisponiveis = [],
  modoTutorial = false,
  integrado = false,
  etapaTutorial,
  onEtapaTutorialChange,
}: Props) {
  const [etapaLocal, setEtapaLocal] = useState(1);
  const confirmarSubstituicao = useRef<HTMLDialogElement>(null);
  const dialogoConfirmacao = useRef<HTMLDialogElement>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const tituloIntegrado = useRef<HTMLHeadingElement>(null);
  const campoAtividade = useRef<HTMLInputElement>(null);
  const etapa = modoTutorial ? etapaTutorial ?? etapaLocal : etapaLocal;
  const setEtapa = (valor: number | ((atual: number) => number)) => {
    if (!modoTutorial) {
      setEtapaLocal(valor);
      if (integrado) requestAnimationFrame(() => tituloIntegrado.current?.focus());
      return;
    }
    const proxima = Math.max(1, Math.min(4, typeof valor === 'function' ? valor(etapa) : valor)) as 1 | 2 | 3 | 4;
    if (onEtapaTutorialChange) onEtapaTutorialChange(proxima);
    else setEtapaLocal(proxima);
  };
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [erro, setErro] = useState('');

  const confirmar = (acao: Confirmacao) => {
    setConfirmacao(acao);
    dialogoConfirmacao.current?.showModal();
  };

  const solicitarSaida = () => {
    if (savingRef.current) return;
    if (modoTutorial) {
      onClose();
      return;
    }
    confirmar({
      titulo: 'Sair do formulário?',
      mensagem: 'Se você sair agora, vai perder as alterações que ainda não foram salvas.',
      rotulo: 'Sair sem salvar',
      aplicar: onClose,
    });
  };

  // Etapa 1 - Disponibilidade
  const [horarioAcordar, setHorarioAcordar] = useState(cronogramaInicial?.horario_acordar || '07:00');
  const [horarioDormir, setHorarioDormir] = useState(cronogramaInicial?.horario_dormir || '23:00');
  const [diasDisponiveis, setDiasDisponiveis] = useState<number[]>(cronogramaInicial?.dias_disponiveis || [1, 2, 3, 4, 5]);

  // Etapa 2 - Atividades Fixas
  const [atividadesFixas, setAtividadesFixas] = useState<AtividadeFixa[]>(() => {
    if (modoTutorial) return [{ nome: 'Aula de exemplo', dias_semana: [1, 3], horario_inicio: '08:00', horario_fim: '09:00' }];
    const activities = new Map<string, AtividadeFixa>();
    for (const session of cronogramaInicial?.sessoes || []) {
      if (session.tipo !== 'atividade_fixa') continue;
      const key = `${session.materia}|${session.horario_inicio}|${session.horario_fim}`;
      const activity = activities.get(key) || {
        nome: session.materia,
        dias_semana: [],
        horario_inicio: session.horario_inicio,
        horario_fim: session.horario_fim,
      };
      if (!activity.dias_semana.includes(session.dia_semana)) activity.dias_semana.push(session.dia_semana);
      activities.set(key, activity);
    }
    return Array.from(activities.values());
  });
  const [novaAtividade, setNovaAtividade] = useState({ nome: '', dias_semana: [] as number[], horario_inicio: '08:00', horario_fim: '09:00' });
  const [atividadeEditando, setAtividadeEditando] = useState<number | null>(null);
  const [categoriaAberta, setCategoriaAberta] = useState(false);
  const [categoriaSelecionada, setCategoriaSelecionada] = useState('');
  const [tentouAdicionarSemDia, setTentouAdicionarSemDia] = useState(false);

  // Etapa 3 - Matérias
  const [materias, setMaterias] = useState<Materia[]>(() => (
    modoTutorial ? [{ id: 'tutorial-matematica', usuario_id: '', nome: 'Matemática', peso_prioridade: 10, cor: CORES_MATERIAS[0] }]
      : recuperarMateriasCronograma(cronogramaInicial?.sessoes || [], materiasDisponiveis, CORES_MATERIAS[0])
  ));
  const [novaMateria, setNovaMateria] = useState({ nome: '', peso_prioridade: 10, cor: CORES_MATERIAS[0] });
  const [materiaCorAberta, setMateriaCorAberta] = useState<string | null>(null);
  const nomesNoPlano = new Set(materias.map(materia => chaveMateria(materia.nome)));
  const nomesSugeridos = new Map([...MATERIAS_SUGERIDAS, ...materiasDisponiveis.map(materia => materia.nome)]
    .map(nome => [chaveMateria(nome), nome]));
  const sugestoesMateria = [...nomesSugeridos].filter(([chave]) => !nomesNoPlano.has(chave)).map(([, nome]) => nome);

  // Etapa 4 - Preferências
  const [periodoPreferido, setPeriodoPreferido] = useState(cronogramaInicial?.periodo_preferido || 'manha');
  const [tempoMaxSemPausa, setTempoMaxSemPausa] = useState(cronogramaInicial?.tempo_max_sem_pausa || 50);
  const [intervaloEntreSessoes, setIntervaloEntreSessoes] = useState<5 | 15>(
    cronogramaInicial?.intervalo_entre_sessoes === 5 ? 5 : 15,
  );
  const [variasMateriasPorDia, setVariasMateriasPorDia] = useState(cronogramaInicial?.varias_materias_por_dia ?? true);
  const [diaRevisaoSelecionado, setDiaRevisaoSelecionado] = useState<number | null>(() => {
    const reviewDays = new Set(
      (cronogramaInicial?.sessoes || [])
        .filter(session => session.tipo === 'revisao')
        .map(session => session.dia_semana),
    );
    return reviewDays.size === 1 ? Array.from(reviewDays)[0] : null;
  });

  const alterarDiasDisponiveis = (dia: number) => {
    const novosDiasDisponiveis = diasDisponiveis.includes(dia)
      ? diasDisponiveis.filter(d => d !== dia)
      : [...diasDisponiveis, dia];
    setDiasDisponiveis(novosDiasDisponiveis);
    if (diaRevisaoSelecionado !== null && !novosDiasDisponiveis.includes(diaRevisaoSelecionado)) {
      setDiaRevisaoSelecionado(null);
    }
  };

  const adicionarAtividade = () => {
    const nome = novaAtividade.nome.slice(0, LIMITE_CARACTERES_NOME).trim();
    if (!nome.trim()) return;
    if (!isValidTime24(novaAtividade.horario_inicio) || !isValidTime24(novaAtividade.horario_fim)) {
      setErro('Informe os horários da atividade no formato 24 horas, por exemplo 22:00.');
      return;
    }
    if (novaAtividade.dias_semana.length === 0) {
      setTentouAdicionarSemDia(true);
      return;
    }
    const atividade = { ...novaAtividade, nome };
    const candidatas = atividadesFixas.filter((_, index) => index !== atividadeEditando);
    const erroAtividade = validarAtividades([...candidatas, atividade]);
    if (erroAtividade) { setErro(erroAtividade); return; }
    setErro('');
    if (atividadeEditando === null) {
      setAtividadesFixas(prev => [...prev, atividade]);
    } else {
      setAtividadesFixas(prev => prev.map((atividade, index) => (
        index === atividadeEditando ? { ...novaAtividade, nome } : atividade
      )));
      setAtividadeEditando(null);
    }
    setTentouAdicionarSemDia(false);
    setNovaAtividade({ nome: '', dias_semana: [], horario_inicio: '08:00', horario_fim: '09:00' });
  };

  const editarAtividade = (index: number) => {
    const atividade = atividadesFixas[index];
    if (!atividade) return;
    setNovaAtividade({ ...atividade, dias_semana: [...atividade.dias_semana] });
    setAtividadeEditando(index);
    setTentouAdicionarSemDia(false);
  };

  const cancelarEdicaoAtividade = () => {
    setAtividadeEditando(null);
    setNovaAtividade({ nome: '', dias_semana: [], horario_inicio: '08:00', horario_fim: '09:00' });
    setTentouAdicionarSemDia(false);
  };

  const solicitarRemocaoAtividade = (indice: number) => {
    const atividade = atividadesFixas[indice];
    confirmar({
      titulo: 'Remover atividade?',
      mensagem: `Deseja remover “${atividade.nome}” do cronograma?`,
      rotulo: 'Remover atividade',
      aplicar: () => {
        setAtividadesFixas(prev => prev.filter((_, posicao) => posicao !== indice));
        if (atividadeEditando === indice) cancelarEdicaoAtividade();
        else if (atividadeEditando !== null && atividadeEditando > indice) setAtividadeEditando(atividadeEditando - 1);
        setErro('');
      },
    });
  };

  const solicitarRemocaoMateria = (materia: Materia) => {
    confirmar({
      titulo: 'Remover matéria?',
      mensagem: `Deseja remover “${materia.nome}” deste cronograma?`,
      rotulo: 'Remover matéria',
      aplicar: () => {
        setMaterias(prev => prev.filter(item => item.id !== materia.id));
        if (materiaCorAberta === String(materia.id)) setMateriaCorAberta(null);
        setErro('');
      },
    });
  };

  const selecionarCategoria = (categoria: string) => {
    setCategoriaSelecionada(categoria);
    const sugestao = ATIVIDADES_SUGERIDAS[categoria]?.[0];
    setNovaAtividade(atividade => ({ ...atividade, nome: sugestao ?? '' }));
    setCategoriaAberta(false);
  };

  const adicionarMateria = () => {
    const nome = novaMateria.nome.slice(0, LIMITE_CARACTERES_NOME).trim();
    if (!nome) return;
    if (materias.some(m => chaveMateria(m.nome) === chaveMateria(nome))) { setErro('Esta matéria já foi adicionada.'); return; }
    const existente = materiasDisponiveis.find(m => chaveMateria(m.nome) === chaveMateria(nome));
    setMaterias(prev => [...prev, existente ? { ...existente } : {
      id: 'temp-' + Math.random().toString(), usuario_id: '', ...novaMateria, nome,
    }]);
    setErro('');
    setNovaMateria({ nome: '', peso_prioridade: 10, cor: CORES_MATERIAS[materias.length % CORES_MATERIAS.length] });
  };

  const validarEtapa = (passo: number): string | null => {
    switch (passo) {
      case 1: return validarDisponibilidade(horarioAcordar, horarioDormir, diasDisponiveis);
      case 2: return validarAtividades(atividadesFixas) ?? (
        atividadeEditando !== null || novaAtividade.nome.trim() ? 'Adicione ou salve a atividade em edição antes de continuar.' : null
      );
      case 3:
        if (!materias.length) return 'Adicione pelo menos uma matéria.';
        return novaMateria.nome.trim() ? 'Adicione a matéria digitada antes de continuar.' : null;
      default:
        return diaRevisaoSelecionado !== null && !diasDisponiveis.includes(diaRevisaoSelecionado)
          ? 'O dia de revisão precisa estar marcado como disponível para estudo.' : null;
    }
  };

  const validarPreenchimento = () => {
    for (const passo of [1, 2, 3, 4]) {
      const mensagem = validarEtapa(passo);
      if (!mensagem) continue;
      if (etapa !== passo) setEtapa(passo);
      setErro(mensagem);
      return false;
    }
    return true;
  };

  const handleFinalizar = async () => {
    // The tour reuses these controls for explanation, without entering any
    // persistence path, even if this handler is invoked directly or repeatedly.
    if (modoTutorial) { setErro('Esta é uma demonstração. Nenhuma alteração será salva.');return; }
    if (savingRef.current || !validarPreenchimento()) return;

    savingRef.current = true;
    setSaving(true);
    setErro('');

    try {
      const sessoesEstudo = gerarCronograma({
        horario_acordar: horarioAcordar,
        horario_dormir: horarioDormir,
        dias_disponiveis: diasDisponiveis,
        materias,
        atividades_fixas: atividadesFixas,
        tempo_max_sem_pausa: tempoMaxSemPausa,
        intervalo_entre_sessoes: intervaloEntreSessoes,
        periodo_preferido: periodoPreferido,
        varias_materias_por_dia: variasMateriasPorDia,
        criar_dia_revisao: diaRevisaoSelecionado !== null,
        dia_revisao: diaRevisaoSelecionado,
        variar_materias_por_dia: true,
        estrategia_poucas: variasMateriasPorDia ? undefined : 'dividir_por_2',
      });
      const sessoes = [
        ...sessoesEstudo,
        ...atividadesFixas.flatMap(atividade => atividade.dias_semana.map(dia => ({
          materia: atividade.nome,
          dia_semana: dia,
          horario_inicio: atividade.horario_inicio,
          horario_fim: atividade.horario_fim,
          tipo: 'atividade_fixa' as const,
        }))),
      ];

      const res = await fetch('/api/cronograma', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: cronogramaInicial?.nome || 'Meu Cronograma',
          horario_acordar: horarioAcordar,
          horario_dormir: horarioDormir,
          dias_disponiveis: diasDisponiveis,
          periodo_preferido: periodoPreferido,
          tempo_max_sem_pausa: tempoMaxSemPausa,
          intervalo_entre_sessoes: intervaloEntreSessoes,
          varias_materias_por_dia: variasMateriasPorDia,
          sessoes,
          materias: materias.map(({ nome, peso_prioridade, cor }) => ({ nome, peso_prioridade, cor })),
        }),
      });

      const resposta = await res.json();
      if (!res.ok) {
        throw new Error(resposta.error || 'Não foi possível salvar o cronograma. Tente novamente.');
      }
      if (!resposta.cronograma) {
        throw new Error(resposta.message || 'O cronograma não foi salvo. Verifique a conexão e tente novamente.');
      }
      onSuccess();
    } catch (e) {
      console.error('Erro ao criar cronograma:', e);
      setErro(e instanceof Error ? e.message : 'Erro ao criar cronograma. Tente novamente.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    background: 'white', border: 'none', borderRadius: 8, padding: '8px 12px',
    fontSize: 15, fontWeight: 600, fontFamily: 'Poppins', color: '#091541', outline: 'none',
  };

  const labelStyle: React.CSSProperties = {
    color: 'white', fontSize: 16, fontWeight: 600, marginBottom: 8, display: 'block',
  };

  return (
    <>
      <style jsx>{`
        .cronograma-wizard-scroll::-webkit-scrollbar {
          display: none;
        }
      `}</style>
      <div
        onClick={solicitarSaida}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1100, padding: 24, fontFamily: 'Poppins',
          overflowY: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}
        className="cronograma-wizard-scroll cronograma-wizard-overlay"
        data-cronograma-integrado={integrado || undefined}
        data-tutorial-demo={modoTutorial ? 'true' : undefined}
      >
        <div
          onClick={event => event.stopPropagation()}
          style={{
          width: '100%', maxWidth: 600,
          maxHeight: 'calc(100dvh - 48px)',
          overflowY: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          background: 'linear-gradient(156deg, #1E55A8 0%, #091541 100%)',
          borderRadius: 25, padding: 32,
          boxShadow: '6px 6px 20px rgba(0, 0, 0, 0.5)',
          }}
          className="cronograma-wizard-scroll cronograma-wizard-card"
          role={modoTutorial || integrado ? 'group' : 'dialog'}
          aria-modal={modoTutorial || integrado ? undefined : true}
          aria-labelledby="cronograma-wizard-titulo"
          aria-busy={saving}
        >
        <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {integrado ? (
          <header className="cronograma-integrado-heading">
            <div className="cronograma-integrado-titulo">
              <h1 id="cronograma-wizard-titulo" ref={tituloIntegrado} tabIndex={-1}>{cronogramaInicial ? 'Editar cronograma' : 'Montar cronograma'}</h1>
              <button type="button" className="cronograma-integrado-fechar" aria-label="Fechar formulário do cronograma" onClick={solicitarSaida}>×</button>
            </div>
            <ol aria-label="Etapas do cronograma">
              {ETAPAS.map((nome, indice) => (
                <li key={nome}>
                  <button type="button" aria-current={etapa === indice + 1 ? 'step' : undefined} onClick={() => {
                    if (etapa === indice + 1) return;
                    setErro('');
                    setEtapa(indice + 1);
                  }}>{indice + 1}. {nome}</button>
                </li>
              ))}
            </ol>
          </header>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 id="cronograma-wizard-titulo" className="cronograma-wizard-title" style={{ color: '#FFDE68', fontSize: 26, fontWeight: 600, margin: 0 }}>
                {cronogramaInicial ? 'Editar cronograma' : 'Criar cronograma'}
              </h2>
              <button type="button" disabled={saving} aria-label="Fechar formulário do cronograma" onClick={solicitarSaida} style={{ background: 'none', border: 'none', color: 'white', fontSize: 28, cursor: 'pointer', lineHeight: 1 }}>×</button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 20 }}>
              {[1,2,3,4].map(e => (
                <div key={e} style={{ flex: 1, height: 6, borderRadius: 3, background: e <= etapa ? '#FFDE68' : 'rgba(255,255,255,0.2)' }} />
              ))}
            </div>
          </>
        )}

        <div className={integrado ? 'cronograma-integrado-conteudo' : undefined}>
        {/* ETAPA 1 */}
        {modoTutorial && <p role="status" style={{ color: '#091541', background: '#FFDE68', borderRadius: 10, padding: '10px 13px', margin: '0 0 18px', fontSize: 13, lineHeight: 1.6, fontWeight: 600 }}>Demonstração: dados de exemplo. Nenhuma alteração será salva.</p>}
        {etapa === 1 && (
          <div data-tutorial="wizard-disponibilidade" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h3 style={{ color: 'white', fontSize: 20, fontWeight: 600, margin: 0 }}>{integrado ? 'Quando você pode estudar?' : 'Disponibilidade'}</h3>

            <div data-tutorial="wizard-horarios" className="cronograma-availability-times" style={{ display: 'flex', gap: 16 }}>
              <div className="cronograma-availability-time-field" style={{ flex: 1 }}>
                <label style={labelStyle}>Horário de acordar</label>
                <TimeInput24 className="cronograma-availability-time-input" label="Horário de acordar" value={horarioAcordar} onChange={setHorarioAcordar} style={inputStyle} />
              </div>
              <div className="cronograma-availability-time-field" style={{ flex: 1 }}>
                <label style={labelStyle}>Horário de dormir</label>
                <TimeInput24 className="cronograma-availability-time-input" label="Horário de dormir" value={horarioDormir} onChange={setHorarioDormir} style={inputStyle} />
              </div>
            </div>

            <div>
              <h4 id="dias-estudo-titulo" style={labelStyle}>{integrado ? 'Dias de estudo' : 'Dias disponíveis para estudo'}</h4>
              <p id="dias-estudo-ajuda" className="cronograma-days-help">{integrado ? "Selecione os dias que você quer reservar para estudo ou revisão." : "Marque os dias em que deseja estudar. Os dias com “Sem estudo” ficam fora das sessões de estudo e revisão. Toque em um dia para mudar."}</p>
              <div data-tutorial="wizard-dias" className="cronograma-days-grid" role="group" aria-labelledby="dias-estudo-titulo" aria-describedby="dias-estudo-ajuda">
                {(integrado ? ORDEM_SEMANA : [0, 1, 2, 3, 4, 5, 6]).map(i => {
                  const d = DIAS_SEMANA[i];
                  const selecionado = diasDisponiveis.includes(i);
                  return <button key={i} type="button" data-dia={d} onClick={() => alterarDiasDisponiveis(i)}
                    aria-pressed={selecionado} aria-label={`${DIAS_COMPLETOS[i]}: ${selecionado ? 'selecionado para estudo' : 'sem estudo'}`}
                    className={`cronograma-day-option${selecionado ? ' cronograma-day-option--selected' : ''}`}>
                    <span>{d}</span><span className="cronograma-day-status"><span aria-hidden="true">{selecionado ? '✓ ' : '− '}</span>{selecionado ? 'Estudo' : 'Sem estudo'}</span>
                  </button>;
                })}
              </div>
              <p className="cronograma-days-summary" role="status">{diasDisponiveis.length} {diasDisponiveis.length === 1 ? 'dia para estudo' : 'dias para estudo'} · {7 - diasDisponiveis.length} {diasDisponiveis.length === 6 ? 'dia sem estudo' : 'dias sem estudo'}</p>
            </div>
          </div>
        )}

        {/* ETAPA 2 */}
        {etapa === 2 && (integrado ? (
          <div data-tutorial="wizard-atividades" className="cronograma-integrado-etapa">
            <h3>O que já ocupa sua semana?</h3>
            {atividadesFixas.length > 0 && (
              <ul className="cronograma-integrado-atividades">
                {atividadesFixas.map((atividade, indice) => (
                  <li key={indice}>
                    <div>
                      <strong>{atividade.nome}</strong>
                      <p>{ORDEM_SEMANA.filter(dia => atividade.dias_semana.includes(dia)).map(dia => DIAS_SEMANA[dia]).join(', ')} · {atividade.horario_inicio}–{atividade.horario_fim}</p>
                    </div>
                    <div className="cronograma-integrado-acoes-atividade">
                      <button type="button" aria-label={`Editar ${atividade.nome}`} onClick={() => {
                        editarAtividade(indice);
                        campoAtividade.current?.focus();
                      }}>Editar</button>
                      <button type="button" className="cronograma-remover" aria-label={`Remover ${atividade.nome}`}
                        onClick={() => solicitarRemocaoAtividade(indice)}>Remover</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="cronograma-integrado-campos-atividade">
              <CampoComSugestoes value={novaAtividade.nome} inputRef={campoAtividade} className="cronograma-integrado-nome"
                label={atividadeEditando === null ? 'Nova atividade' : 'Editar atividade'} placeholder="Ex.: Aula de inglês"
                tituloLista="Sugestões de atividades" opcoes={NOMES_DE_ATIVIDADES}
                onChange={nome => setNovaAtividade(prev => ({ ...prev, nome }))} />
              <div className="cronograma-integrado-campo cronograma-integrado-inicio">
                <label>Início</label>
                <TimeInput24 className="cronograma-availability-time-input" label="Início" value={novaAtividade.horario_inicio} onChange={horario_inicio => setNovaAtividade(prev => ({ ...prev, horario_inicio }))} style={inputStyle} />
              </div>
              <div className="cronograma-integrado-campo cronograma-integrado-fim">
                <label>Fim</label>
                <TimeInput24 className="cronograma-availability-time-input" label="Fim" value={novaAtividade.horario_fim} onChange={horario_fim => setNovaAtividade(prev => ({ ...prev, horario_fim }))} style={inputStyle} />
              </div>
              <div className="cronograma-integrado-campo cronograma-integrado-dias">
                <label id="cronograma-dias-atividade">Dias da atividade</label>
                <div role="group" aria-labelledby="cronograma-dias-atividade">
                  {ORDEM_SEMANA.map(dia => {
                    const marcado = novaAtividade.dias_semana.includes(dia);
                    return <button type="button" key={dia} aria-label={DIAS_COMPLETOS[dia]} aria-pressed={marcado} onClick={() => {
                      setTentouAdicionarSemDia(false);
                      setNovaAtividade(prev => ({ ...prev, dias_semana: marcado ? prev.dias_semana.filter(item => item !== dia) : [...prev.dias_semana, dia] }));
                    }}>{DIAS_SEMANA[dia]}</button>;
                  })}
                </div>
                {tentouAdicionarSemDia && <p role="alert">Selecione pelo menos um dia para esta atividade.</p>}
              </div>
              <div className="cronograma-integrado-adicionar">
                <button type="button" onClick={adicionarAtividade} disabled={!novaAtividade.nome.trim()}>{atividadeEditando === null ? 'Adicionar atividade' : 'Salvar atividade'}</button>
                {atividadeEditando !== null && <button type="button" onClick={cancelarEdicaoAtividade}>Cancelar edição</button>}
              </div>
            </div>
          </div>
        ) : (
          <div data-tutorial="wizard-atividades" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h3 style={{ color: 'white', fontSize: 20, fontWeight: 600, margin: 0 }}>{integrado ? 'Quais compromissos você já tem?' : 'Atividades Fixas (opcional)'}</h3>
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: 600, margin: 0 }}>
              Informe aulas, esportes ou compromissos que já têm horário definido.
            </p>
            {cronogramaInicial && !cronogramaInicial.sessoes.some(session => session.tipo === 'atividade_fixa') && (
              <p style={{ color: '#FFDE68', fontSize: 13, fontWeight: 600, margin: 0 }}>
                Este cronograma não tem atividades fixas registradas. Adicione seus compromissos, se necessário.
              </p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={categoriaAberta}
                  onClick={() => setCategoriaAberta(aberta => !aberta)}
                  style={{
                    ...inputStyle,
                    width: '100%',
                    height: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span>{categoriaSelecionada ? `📋 ${categoriaSelecionada}` : '📋 Selecionar categoria...'}</span>
                  <span aria-hidden="true" style={{ fontSize: 12 }}>{categoriaAberta ? '▲' : '▼'}</span>
                </button>
                {categoriaAberta && (
                  <div
                    role="listbox"
                    aria-label="Categorias de atividade"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      zIndex: 5,
                      maxHeight: 220,
                      overflowY: 'auto',
                      padding: 6,
                      borderRadius: 12,
                      border: '1px solid rgba(255,222,104,0.45)',
                      background: 'linear-gradient(156deg, #1E55A8 0%, #091541 100%)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
                    }}
                  >
                    {Object.keys(ATIVIDADES_SUGERIDAS).map(categoria => (
                      <button
                        key={categoria}
                        type="button"
                        role="option"
                        aria-selected={categoriaSelecionada === categoria}
                        onClick={() => selecionarCategoria(categoria)}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          border: 'none',
                          borderRadius: 8,
                          background: categoriaSelecionada === categoria ? 'rgba(255,222,104,0.18)' : 'transparent',
                          color: categoriaSelecionada === categoria ? '#FFDE68' : 'white',
                          fontSize: 14,
                          fontWeight: 600,
                          fontFamily: 'Poppins',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={event => {
                          event.currentTarget.style.background = 'rgba(255,222,104,0.18)';
                        }}
                        onMouseLeave={event => {
                          event.currentTarget.style.background = categoriaSelecionada === categoria ? 'rgba(255,222,104,0.18)' : 'transparent';
                        }}
                      >
                        {categoria}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <input
                  placeholder="Nome da atividade"
                  value={novaAtividade.nome}
                  maxLength={LIMITE_CARACTERES_NOME}
                  onChange={e => setNovaAtividade(p => ({ ...p, nome: e.target.value.slice(0, LIMITE_CARACTERES_NOME) }))}
                  style={{ ...inputStyle, width: '100%', height: 44 }}
                />
                <span style={{ alignSelf: 'flex-end', color: 'rgba(255,255,255,0.6)', fontSize: 12, lineHeight: '16px' }}>
                  {novaAtividade.nome.length}/{LIMITE_CARACTERES_NOME}
                </span>
              </div>

              <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>
                Dias da atividade — podem incluir dias sem estudo.
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {DIAS_SEMANA.map((d, i) => (
                  <button key={i} type="button" aria-pressed={novaAtividade.dias_semana.includes(i)} onClick={() => {
                    const dias = novaAtividade.dias_semana;
                    const novosDias = dias.includes(i) ? dias.filter(x => x !== i) : [...dias, i];
                    setNovaAtividade(p => ({ ...p, dias_semana: novosDias }));
                    if (novosDias.length > 0) setTentouAdicionarSemDia(false);
                  }}
                    style={{
                      padding: '6px 12px', borderRadius: 6, border: '2px solid',
                      borderColor: novaAtividade.dias_semana.includes(i) ? '#FFDE68' : 'rgba(255,255,255,0.3)',
                      background: novaAtividade.dias_semana.includes(i) ? 'rgba(255,222,104,0.2)' : 'transparent',
                      color: novaAtividade.dias_semana.includes(i) ? '#FFDE68' : 'white',
                      fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'Poppins',
                    }}>
                    {d}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ ...labelStyle, fontSize: 13 }}>Início</label>
                  <TimeInput24 label="Horário de início" value={novaAtividade.horario_inicio}
                    onChange={value => setNovaAtividade(p => ({ ...p, horario_inicio: value }))}
                    style={inputStyle} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ ...labelStyle, fontSize: 13 }}>Fim</label>
                  <TimeInput24 label="Horário de fim" value={novaAtividade.horario_fim}
                    onChange={value => setNovaAtividade(p => ({ ...p, horario_fim: value }))}
                    style={inputStyle} />
                </div>
              </div>

              {tentouAdicionarSemDia && novaAtividade.dias_semana.length === 0 && (
                <span style={{ color: '#FFDE68', fontSize: 13, fontWeight: 600 }}>
                  Marque pelo menos um dia para adicionar a atividade.
                </span>
              )}
              <button
                onClick={adicionarAtividade}
                type="button"
                disabled={!novaAtividade.nome.trim()}
                style={{
                  padding: '10px', borderRadius: 8, border: '2px dashed rgba(255,255,255,0.4)',
                  background: 'transparent',
                  color: !novaAtividade.nome.trim() ? 'rgba(255,255,255,0.45)' : 'white',
                  fontSize: 15, fontWeight: 600,
                  cursor: !novaAtividade.nome.trim() ? 'not-allowed' : 'pointer',
                  fontFamily: 'Poppins',
                }}>
                {atividadeEditando === null ? '+ Adicionar atividade' : 'Salvar alterações'}
              </button>
              {atividadeEditando !== null && (
                <button
                  type="button"
                  onClick={cancelarEdicaoAtividade}
                  style={{
                    padding: '8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.3)',
                    background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: 14,
                    fontWeight: 600, cursor: 'pointer', fontFamily: 'Poppins',
                  }}
                >
                  Cancelar edição
                </button>
              )}
            </div>

            {atividadesFixas.length > 0 && (
              <div>
                <div style={{ color: '#FFDE68', fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Adicionadas:</div>
                {atividadesFixas.map((a, i) => (
                  <div key={i} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                    background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', marginBottom: 6,
                  }}>
                    <div style={{ color: 'white', fontSize: 14, fontWeight: 600, minWidth: 0 }}>
                      <div>{a.nome} – {a.horario_inicio} às {a.horario_fim}</div>
                      <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 12, marginTop: 2 }}>
                        {a.dias_semana.length > 0 ? a.dias_semana.map(dia => DIAS_SEMANA[dia]).join(', ') : 'Selecione novamente os dias disponíveis para estudo'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => editarAtividade(i)}
                        style={{ background: 'none', border: 'none', color: '#FFDE68', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'Poppins' }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${a.nome}`}
                        onClick={() => solicitarRemocaoAtividade(i)}
                        style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: 18 }}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* ETAPA 3 */}
        {etapa === 3 && (integrado ? (
          <div data-tutorial="wizard-materias" className="cronograma-integrado-etapa">
            <h3>Quais matérias entram no plano?</h3>
            <div className="cronograma-integrado-materia-nova">
              <CampoComSugestoes label="Nova matéria" placeholder="Digite ou selecione"
                tituloLista="Sugestões de matérias" opcoes={sugestoesMateria} value={novaMateria.nome}
                onChange={nome => setNovaMateria(prev => ({ ...prev, nome }))} />
              <div className="cronograma-integrado-adicionar"><button type="button" onClick={adicionarMateria} disabled={!novaMateria.nome.trim()}>Adicionar</button></div>
            </div>
            <ul className="cronograma-integrado-materias">
              {materias.map(materia => (
                <li key={materia.id}>
                  <div className="cronograma-integrado-materia-linha">
                    <button type="button" className="cronograma-integrado-amostra" title="Escolher cor"
                      aria-label={`Escolher cor para ${materia.nome}`} aria-expanded={materiaCorAberta === String(materia.id)}
                      onClick={() => setMateriaCorAberta(atual => atual === String(materia.id) ? null : String(materia.id))}>
                      <span style={{ background: materia.cor }} />
                    </button>
                    <span className="cronograma-materia-nome">{materia.nome}</span>
                    <PrioridadeMateria materia={materia} onChange={peso_prioridade => {
                      setMaterias(prev => prev.map(item => item.id === materia.id ? { ...item, peso_prioridade } : item));
                    }} />
                    <button type="button" className="cronograma-remover cronograma-remover-materia" title="Remover matéria"
                      aria-label={`Remover matéria ${materia.nome}`} onClick={() => solicitarRemocaoMateria(materia)}>
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                      </svg>
                    </button>
                  </div>
                  {materiaCorAberta === String(materia.id) && (
                    <div className="cronograma-integrado-cores" role="group" aria-label={`Cor de ${materia.nome}`}>
                      {CORES_MATERIAS.map(cor => <button key={cor} type="button" style={{ background: cor }} aria-label={`Selecionar cor ${cor}`}
                        aria-pressed={materia.cor.toLowerCase() === cor.toLowerCase()}
                        onClick={() => setMaterias(prev => prev.map(item => item.id === materia.id ? { ...item, cor } : item))} />)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div data-tutorial="wizard-materias" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h3 style={{ color: 'white', fontSize: 20, fontWeight: 600, margin: 0 }}>{integrado ? 'O que você quer estudar?' : 'Matérias'}</h3>

            <div>
              <label style={labelStyle}>Sugestões</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {MATERIAS_SUGERIDAS.filter(m => !materias.some(x => chaveMateria(x.nome) === chaveMateria(m))).map(m => (
                  <button key={m} onClick={() => {
                    const existente = materiasDisponiveis.find(item => chaveMateria(item.nome) === chaveMateria(m));
                    setMaterias(prev => [...prev, existente ? { ...existente } : {
                      id: 'temp-' + Math.random().toString(), usuario_id: '', nome: m,
                      peso_prioridade: 10, cor: CORES_MATERIAS[prev.length % CORES_MATERIAS.length],
                    }]);
                  }}
                    style={{
                      padding: '6px 12px', borderRadius: 8, border: '2px solid rgba(255,255,255,0.3)',
                      background: 'rgba(255,255,255,0.07)', color: 'white',
                      fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'Poppins',
                    }}>
                    + {m}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  placeholder="Outra matéria"
                  value={novaMateria.nome}
                  maxLength={LIMITE_CARACTERES_NOME}
                  onChange={e => setNovaMateria(p => ({ ...p, nome: e.target.value.slice(0, LIMITE_CARACTERES_NOME) }))}
                  style={{ ...inputStyle, width: '100%', height: 40 }}
                />
                <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11, textAlign: 'right', marginTop: 2 }}>
                  {novaMateria.nome.length}/{LIMITE_CARACTERES_NOME}
                </div>
              </div>
              <button onClick={adicionarMateria}
                style={{
                  padding: '0 16px', borderRadius: 8, border: 'none',
                  background: '#FFDE68', color: '#091541', fontSize: 15, fontWeight: 600,
                  cursor: 'pointer', fontFamily: 'Poppins', height: 40,
                }}>
                Adicionar
              </button>
            </div>

            {materias.length > 0 && (
              <div>
                <div style={{ color: '#FFDE68', fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Matérias selecionadas:</div>
                <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginBottom: 10 }}>
                  Clique na bolinha ao lado da matéria para escolher entre as cores predefinidas.
                </div>
                {materias.map((m, i) => (
                  <div key={m.id} style={{ marginBottom: 8 }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      background: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: '10px 14px',
                    }}>
                      <button
                        type="button"
                        title={`Escolher cor para ${m.nome}`}
                        aria-label={`Escolher cor para ${m.nome}`}
                        aria-expanded={materiaCorAberta === String(m.id)}
                        onClick={() => setMateriaCorAberta(prev => prev === String(m.id) ? null : String(m.id))}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: m.cor,
                          border: '2px solid rgba(255,255,255,0.85)',
                          boxShadow: '0 0 0 1px rgba(0,0,0,0.25)',
                          flexShrink: 0,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                      <span style={{ color: 'white', fontSize: 15, fontWeight: 600, flex: 1 }}>{m.nome}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: 600 }}>Prioridade:</span>
                        <select
                          data-tutorial="wizard-pesos"
                          aria-label={`Prioridade de ${m.nome}`}
                          value={m.peso_prioridade}
                          onChange={e => setMaterias(prev => prev.map((x, j) => j === i ? { ...x, peso_prioridade: Number(e.target.value) } : x))}
                          style={{ ...inputStyle, padding: '4px 8px', fontSize: 13 }}
                        >
                          {[5, 10, 15, 20, 25].map(p => <option key={p} value={p}>{['Baixo', 'Normal', 'Alto', 'Muito Alto', 'Máximo'][[5,10,15,20,25].indexOf(p)]}</option>)}
                        </select>
                      </div>
                      <button type="button" aria-label={`Remover matéria ${m.nome}`} onClick={() => solicitarRemocaoMateria(m)}
                        style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: 20 }}>×</button>
                    </div>
                    {materiaCorAberta === String(m.id) && (
                      <div
                        role="group"
                        aria-label={`Cores predefinidas para ${m.nome}`}
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: '12px 14px',
                          background: 'rgba(255,255,255,0.06)',
                          borderRadius: '0 0 10px 10px',
                        }}
                      >
                        {CORES_MATERIAS.map(cor => (
                          <button
                            key={cor}
                            type="button"
                            aria-label={`Selecionar cor ${cor}`}
                            aria-pressed={m.cor.toLowerCase() === cor.toLowerCase()}
                            onClick={() => {
                              setMaterias(prev => prev.map(x => String(x.id) === String(m.id) ? { ...x, cor } : x));
                              setMateriaCorAberta(null);
                            }}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: '50%',
                              background: cor,
                              border: m.cor.toLowerCase() === cor.toLowerCase() ? '3px solid white' : '2px solid rgba(255,255,255,0.45)',
                              boxShadow: m.cor.toLowerCase() === cor.toLowerCase() ? '0 0 0 2px #FFDE68' : 'none',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* ETAPA 4 */}
        {etapa === 4 && (integrado ? (
          <div data-tutorial="wizard-preferencias" className="cronograma-integrado-etapa">
            <h3>Como você prefere estudar?</h3>
            <div className="cronograma-integrado-campos-preferencias">
              <label className="cronograma-integrado-campo">Período de preferência
                <select value={periodoPreferido} onChange={event => setPeriodoPreferido(event.target.value)}>
                  <option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option>
                </select>
              </label>
              <label className="cronograma-integrado-campo">Pausa entre sessões
                <select value={intervaloEntreSessoes} onChange={event => setIntervaloEntreSessoes(event.target.value === '5' ? 5 : 15)}>
                  <option value={5}>5 min</option><option value={15}>15 min</option>
                </select>
              </label>
              <label className="cronograma-integrado-campo">Tempo máximo de foco
                <select value={tempoMaxSemPausa} onChange={event => setTempoMaxSemPausa(Number(event.target.value))}>
                  {[...new Set([...Array.from({ length: 14 }, (_, i) => 25 + i * 5), tempoMaxSemPausa])].sort((a, b) => a - b).map(tempo => <option key={tempo} value={tempo}>{tempo} min</option>)}
                </select>
              </label>
              <label className="cronograma-integrado-campo">Matérias por dia
                <select value={String(variasMateriasPorDia)} onChange={event => setVariasMateriasPorDia(event.target.value === 'true')}>
                  <option value="true">Várias matérias</option><option value="false">Menos matérias</option>
                </select>
              </label>
            </div>
            <div className="cronograma-integrado-revisao">
              <h4 id="cronograma-revisao-titulo">Dia exclusivo para revisão</h4>
              <div className="cronograma-days-grid" role="group" aria-labelledby="cronograma-revisao-titulo">
                {ORDEM_SEMANA.map(dia => {
                  const disponivel = diasDisponiveis.includes(dia);
                  const selecionado = diaRevisaoSelecionado === dia;
                  const status = !disponivel ? 'Sem estudo' : selecionado ? 'Revisão' : 'Disponível';
                  return <button type="button" key={dia} disabled={!disponivel} aria-label={DIAS_COMPLETOS[dia] + ', ' + status} aria-pressed={selecionado}
                    className={'cronograma-day-option' + (selecionado ? ' cronograma-day-option--selected' : '')}
                    onClick={() => setDiaRevisaoSelecionado(selecionado ? null : dia)}>
                    <span>{DIAS_SEMANA[dia]}</span><span className="cronograma-day-status">{status}</span>
                  </button>;
                })}
              </div>
              <p className="cronograma-integrado-resumo-revisao">
                {diaRevisaoSelecionado === null ? 'Revisão sem dia exclusivo' : DIAS_COMPLETOS[diaRevisaoSelecionado].split('-')[0] + ' · Revisão'}
                {diasDisponiveis.length < 7 && <span>{ORDEM_SEMANA.filter(dia => !diasDisponiveis.includes(dia)).map(dia => DIAS_COMPLETOS[dia].split('-')[0]).join(', ')} · Sem estudo</span>}
              </p>
            </div>
          </div>
        ) : (
          <div data-tutorial="wizard-preferencias" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h3 style={{ color: 'white', fontSize: 20, fontWeight: 600, margin: 0 }}>{integrado ? 'Como você prefere estudar?' : 'Preferências'}</h3>

            <div>
              <label style={labelStyle}>Período preferido de estudo</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {['manha', 'tarde', 'noite'].map(p => (
                  <button key={p} onClick={() => setPeriodoPreferido(p)}
                    style={{
                      flex: 1, padding: '10px', borderRadius: 8, border: '2px solid',
                      borderColor: periodoPreferido === p ? '#FFDE68' : 'rgba(255,255,255,0.3)',
                      background: periodoPreferido === p ? 'rgba(255,222,104,0.2)' : 'transparent',
                      color: periodoPreferido === p ? '#FFDE68' : 'white',
                      fontWeight: 600, fontSize: 15, cursor: 'pointer', fontFamily: 'Poppins',
                      textTransform: 'capitalize',
                    }}>
                    {p === 'manha' ? 'Manhã' : p.charAt(0).toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={labelStyle}>Tempo máximo sem pausa: {tempoMaxSemPausa} min</label>
              <input type="range" min="25" max="90" step="5" value={tempoMaxSemPausa}
                onChange={e => setTempoMaxSemPausa(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#FFDE68' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600 }}>
                <span>25 min</span><span>90 min</span>
              </div>
            </div>

            <div>
              <label style={labelStyle}>Intervalo entre as sessões</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {([5, 15] as const).map(intervalo => (
                  <button
                    key={intervalo}
                    type="button"
                    onClick={() => setIntervaloEntreSessoes(intervalo)}
                    aria-pressed={intervaloEntreSessoes === intervalo}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 8,
                      border: '2px solid',
                      borderColor: intervaloEntreSessoes === intervalo ? '#FFDE68' : 'rgba(255,255,255,0.3)',
                      background: intervaloEntreSessoes === intervalo ? 'rgba(255,222,104,0.2)' : 'transparent',
                      color: intervaloEntreSessoes === intervalo ? '#FFDE68' : 'white',
                      fontWeight: 600,
                      fontSize: 14,
                      cursor: 'pointer',
                      fontFamily: 'Poppins',
                    }}
                  >
                    {intervalo} minutos
                  </button>
                ))}
              </div>
            </div>

              <div>
                <label style={labelStyle}>Prefere estudar</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {[true, false].map(v => (
                  <button key={String(v)} onClick={() => setVariasMateriasPorDia(v)}
                    style={{
                      flex: 1, padding: '10px', borderRadius: 8, border: '2px solid',
                      borderColor: variasMateriasPorDia === v ? '#FFDE68' : 'rgba(255,255,255,0.3)',
                      background: variasMateriasPorDia === v ? 'rgba(255,222,104,0.2)' : 'transparent',
                      color: variasMateriasPorDia === v ? '#FFDE68' : 'white',
                      fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'Poppins',
                    }}>
                    {v ? 'Muitas matérias/dia' : 'Menos matérias/dia'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ color: 'white', fontSize: 14, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                Dia exclusivo para revisão (opcional)
              </label>
              <p id="dias-revisao-ajuda" className="cronograma-days-help">A revisão só pode ocupar um dia marcado para estudo na etapa 1. Os dias com “Sem estudo” estão indisponíveis aqui.</p>
              <div className="cronograma-days-grid" role="group" aria-label="Escolher dia de revisão" aria-describedby="dias-revisao-ajuda">
                {DIAS_SEMANA.map((dia, index) => {
                  const disponivel = diasDisponiveis.includes(index);
                  return (
                    <button
                      key={dia}
                      type="button"
                      data-dia={dia}
                      disabled={!disponivel}
                      aria-pressed={diaRevisaoSelecionado === index}
                      aria-label={`${DIAS_COMPLETOS[index]}: ${!disponivel ? 'indisponível, dia sem estudo' : diaRevisaoSelecionado === index ? 'selecionado para revisão' : 'disponível para revisão'}`}
                      className={`cronograma-day-option${!disponivel ? ' cronograma-day-option--unavailable' : diaRevisaoSelecionado === index ? ' cronograma-day-option--selected' : ''}`}
                      onClick={() => {
                        if (!disponivel) {
                          setErro('Selecione primeiro o dia como disponível para estudo.');
                          return;
                        }
                        setDiaRevisaoSelecionado((prev) => prev === index ? null : index);
                        setErro('');
                      }}
                    >
                      <span>{dia}</span><span className="cronograma-day-status"><span aria-hidden="true">{!disponivel ? '− ' : diaRevisaoSelecionado === index ? '✓ ' : '+ '}</span>{!disponivel ? 'Sem estudo' : diaRevisaoSelecionado === index ? 'Revisão' : 'Disponível'}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="cronograma-days-change" onClick={() => { setEtapa(1); setErro(''); }}>Alterar dias de estudo na etapa 1</button>
            </div>


          </div>
        ))}

        {erro && <div role="alert" style={{ marginTop: 16, background: 'rgba(255,0,0,0.15)', border: '1px solid rgba(255,0,0,0.4)', borderRadius: 8, padding: '10px 16px', color: '#ffaaaa', fontSize: 15, fontWeight: 600 }}>{erro}</div>}

        {/* Navigation */}
        <div className="cronograma-wizard-navigation" style={{ display: 'flex', gap: 12, marginTop: 28 }}>
          {(etapa > 1 || integrado) && (
            <button type="button" disabled={saving} onClick={() => { if (etapa === 1) { solicitarSaida(); return; } setErro(''); setEtapa(e => e - 1); }}
              style={{
                flex: 1, padding: '14px', borderRadius: 12, border: '2px solid rgba(255,255,255,0.3)',
                background: 'transparent', color: 'white', fontSize: 17, fontWeight: 600,
                cursor: 'pointer', fontFamily: 'Poppins',
              }}>
              {etapa === 1 ? 'Cancelar' : 'Voltar'}
            </button>
          )}
          {etapa < 4 ? (
            <button onClick={() => {
              const mensagem = modoTutorial ? null : validarEtapa(etapa);
              if (mensagem) { setErro(mensagem); return; }
              setErro(''); setEtapa(e => e + 1);
            }}
              style={{
                flex: 1, padding: '14px', borderRadius: 12, border: 'none',
                background: '#FFDE68', color: '#091541', fontSize: 17, fontWeight: 600,
                cursor: 'pointer', fontFamily: 'Poppins',
              }}>
              {integrado ? 'Continuar' : 'Próximo'}
            </button>
          ) : (
            <button data-tutorial="wizard-gerar" onClick={() => {
              if (modoTutorial) onClose();
              else if (integrado && cronogramaInicial) {
                if (validarPreenchimento()) confirmarSubstituicao.current?.showModal();
              }
              else return handleFinalizar();
            }} disabled={saving}
              style={{
                flex: 1, padding: '14px', borderRadius: 12, border: 'none',
                background: saving ? 'rgba(255,255,255,0.2)' : '#FFDE68',
                color: saving ? 'rgba(255,255,255,0.4)' : '#091541',
                fontSize: 17, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'Poppins',
              }}>
              {modoTutorial ? 'Encerrar demonstração' : saving ? 'Gerando cronograma...' : integrado ? cronogramaInicial ? 'Salvar cronograma' : 'Criar cronograma' : 'Criar Cronograma'}
            </button>
          )}
        </div>
        </div>
        </fieldset>
        <dialog ref={dialogoConfirmacao} className="cronograma-integrado-dialog" aria-labelledby="cronograma-acao-titulo"
          aria-describedby="cronograma-acao-descricao" onClose={event => {
            if (!event.currentTarget.open) setConfirmacao(null);
          }}>
          <header><h2 id="cronograma-acao-titulo">{confirmacao?.titulo}</h2></header>
          <p id="cronograma-acao-descricao">{confirmacao?.mensagem}</p>
          <footer>
            <button type="button" onClick={() => dialogoConfirmacao.current?.close()}>Voltar</button>
            <button type="button" className="cronograma-confirmar-perda" onClick={() => {
              dialogoConfirmacao.current?.close();
              confirmacao?.aplicar();
            }}>{confirmacao?.rotulo}</button>
          </footer>
        </dialog>
        {integrado && cronogramaInicial && (
          <dialog ref={confirmarSubstituicao} className="cronograma-integrado-dialog" aria-labelledby="cronograma-confirmar-titulo">
            <header>
              <h2 id="cronograma-confirmar-titulo">Substituir cronograma?</h2>
              <button type="button" aria-label="Fechar confirmação" onClick={() => confirmarSubstituicao.current?.close()}>×</button>
            </header>
            <p>O novo plano passa a valer para as próximas sessões.</p>
            <footer>
              <button type="button" onClick={() => confirmarSubstituicao.current?.close()}>Voltar</button>
              <button type="button" onClick={() => {
                confirmarSubstituicao.current?.close();
                void handleFinalizar();
              }}>Substituir cronograma</button>
            </footer>
          </dialog>
        )}
        </div>
      </div>
    </>
  );
}
