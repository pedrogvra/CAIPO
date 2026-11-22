'use client';

import { programarAvisoFoco } from '@/lib/push-client';

import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { v4 as uuid } from 'uuid';
import { SkeletonPagina, Spinner } from '@/components/layout/Carregamento';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import { cronogramaDiaTutorial } from '@/lib/tutorial-exemplos';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Image from 'next/image';
import { usePomodoro } from '@/hooks/usePomodoro';
import type { PomodoroEstado } from '@/types/pomodoro';
import { usePomodoroFocus } from '@/contexts/PomodoroFocusContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import PainelDialogo from '@/components/conta/PainelDialogo';
import painelStyles from '@/components/conta/PainelDialogo.module.css';
import CronogramaDoDia from '@/components/pomodoro/CronogramaDoDia';
import styles from './PomodoroSchedule.module.css';
import dialogStyles from '@/components/cronograma/StudyDialog.module.css';
import { useDataLocal } from '@/hooks/useDataLocal';
import { CONFIG_POMODORO_PADRAO,duracaoSessaoCronograma,limitarTempo,LIMITES_POMODORO,normalizarConfig,type CampoPomodoro } from '@/lib/pomodoro-config';
import { atualizarEstudo,chaveEstudo,dataLocalIso,type CronogramaDia,type ItemEstudoDia,type StatusEstudo } from '@/lib/cronograma-acompanhamento';

type ChecklistItem = { id: string; texto: string; checked: boolean };

const CHECKLIST_INICIAL: ChecklistItem[] = [
  { id: '1', texto: 'Material separado?', checked: false },
  { id: '2', texto: 'Ambiente organizado?', checked: false },
  { id: '3', texto: 'Sei o que vou estudar?', checked: false },
];

const MENSAGENS_MOTIVACIONAIS = [
  'Continue assim! Cada minuto conta.',
  'Foco total! Você está indo muito bem.',
  'Ótimo trabalho! Não desista agora.',
  'Concentração é o segredo do sucesso.',
  'Você é capaz! Mantenha o ritmo.',
];

type Modo = 'focus' | 'pausa_curta' | 'pausa_longa';

async function salvarRegistroPomodoro(
  usuarioId: string,
  sessao: { materia_nome: string | null; duracao_planejada: number; duracao_real: number; status: 'concluida' | 'interrompida'; motivo_pausa?: string },
) {
  const body = JSON.stringify({
    ...sessao,
    sessao_id: uuid(),
    usuario_id: usuarioId,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const controller = new AbortController();
    const limite = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch('/api/pomodoro/sessao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });
      if (response.status >= 500) continue;
      if (!response.ok) break;
      const data = await response.json() as { sessao?: { id?: string } } | null;
      if (data?.sessao?.id) return;
    } catch {
      // A lost response can be retried safely with the same session ID.
    } finally {
      clearTimeout(limite);
    }
  }
  throw new Error('Não foi possível salvar a sessão.');
}

const SOMBRA_CARD = '6px 6px 10.6px rgba(0, 0, 0, 0.25)';
const MODOS: Record<Modo, string> = { focus: 'Foco', pausa_curta: 'Pausa curta', pausa_longa: 'Pausa longa' };
const CAMPOS_TEMPO: Array<{ campo: CampoPomodoro; label: string }> = [
  { campo: 'tempo_foco', label: 'Foco' },
  { campo: 'tempo_pausa_curta', label: 'Pausa curta' },
  { campo: 'tempo_pausa_longa', label: 'Pausa longa' },
];
const legendaSessao = (item: ItemEstudoDia) => item.tipo === 'revisao' ? 'Revisão' : 'Sessão de estudo';
const MENSAGEM_TEMPOS_BLOQUEADOS = 'Encerre ou conclua a sessão para ajustar os tempos.';
const idCampoTempo = (campo: CampoPomodoro) => 'pomodoro-ajustes-' + campo;

function erroDeDuracao(campo: CampoPomodoro, valor: string | number) {
  if (valor === '') return 'Informe a duração em minutos.';
  const minutos = Number(valor);
  if (!Number.isInteger(minutos)) return 'Use um número inteiro de minutos.';
  const { min, max } = LIMITES_POMODORO[campo];
  return minutos < min || minutos > max ? `Informe de ${min} a ${max} minutos.` : '';
}

function AnelPomodoro({ restante, ciclo }: { restante: number; ciclo: string }) {
  return (
    <svg className={styles.ring} viewBox="0 0 140 140" aria-hidden="true">
      <circle className={styles.ringTrack} cx="70" cy="70" r="64" />
      <circle key={ciclo} className={styles.ringProgress} cx="70" cy="70" r="64" pathLength="100"
        strokeDasharray="100" strokeDashoffset={100 - restante} visibility={restante > 0 ? undefined : 'hidden'} />
    </svg>
  );
}

function PomodoroDialog({ id, titulo, children, onClose }: { id: string; titulo: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className={dialogStyles.dialog} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className={dialogStyles.heading}>
        <h2 id={id}>{titulo}</h2>
        <button type="button" className={dialogStyles.close} onClick={onClose} aria-label="Fechar" />
      </header>
      {children}
    </dialog>
  );
}

export default function PomodoroTimer() {
  const router = useRouter();
  const pathname = usePathname();
  const { usuario, loading, questionarioStatus, refreshQuestionario } = useAuth();
  const passoTutorial = useTutorialCaipo()?.demonstracao;
  const demonstracao = pathname === '/pomodoro' && Boolean(passoTutorial);
  const { registerFocusGuard, requestNavigation } = usePomodoroFocus();
  const { notificarSucesso, notificarErro } = useNotificacao();
  const [config, setConfig] = useState(CONFIG_POMODORO_PADRAO);
  const configPendenteRef=useRef<ReturnType<typeof normalizarConfig>|null>(null);
  const cicloAtivoRef=useRef(false);
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(CHECKLIST_INICIAL);
  const [mostraChecklist, setMostraChecklist] = useState(false);
  const [mostraFinalizar, setMostraFinalizar] = useState(false);
  const [mostraAvisoFoco, setMostraAvisoFoco] = useState(false);
  const [mostraFimDescanso, setMostraFimDescanso] = useState(false);
  const [modoPendente, setModoPendente] = useState<Modo | null>(null);
  const [mensagemCaipo, setMensagemCaipo] = useState<string | undefined>();
  const [materiaNome, setMateriaNome] = useState('');
  const [mostraCronograma,setMostraCronograma]=useState(false);
  const [sessaoEscolhida,setSessaoEscolhida]=useState<ItemEstudoDia|null>(null);
  const [rascunhosTempo, setRascunhosTempo] = useState<Partial<Record<CampoPomodoro, string>>>({});
  const dataLocal = useDataLocal();
  const hoje = dataLocal ? dataLocalIso(dataLocal) : null;
  const [planoDia, setPlanoDia] = useState<CronogramaDia | null>(null);
  const [diaConsultado, setDiaConsultado] = useState<string | null>(null);
  const consultaDia = hoje && usuario?.id ? `${usuario.id}:${hoje}` : null;
  const tempoFocoEfetivo=sessaoEscolhida?duracaoSessaoCronograma(sessaoEscolhida):config.tempo_foco;
  const [mensagemCronograma,setMensagemCronograma]=useState('');
  const [dataCronograma,setDataCronograma]=useState<string|undefined>();
  const [iniciandoFoco,setIniciandoFoco]=useState(false);
  const sessaoEscolhidaRef=useRef<ItemEstudoDia|null>(null);
  const usuarioFocoRef=useRef<string|null>(null);
  const filaStatusRef=useRef<Promise<void>>(Promise.resolve());
  const [revisaoCronograma,setRevisaoCronograma]=useState(0);
  const sincronizarEstudo=useCallback((item:ItemEstudoDia,status:StatusEstudo)=>{
    // Serialize pause/resume/end writes so a slow pause cannot overwrite a later resume.
    const salvar=filaStatusRef.current.catch(()=>{}).then(()=>atualizarEstudo(item,status));
    filaStatusRef.current=salvar;
    return salvar.then(()=>{
      const atual=sessaoEscolhidaRef.current;
      if(atual&&chaveEstudo(atual)===chaveEstudo(item)){
        const atualizada={...atual,status};sessaoEscolhidaRef.current=atualizada;setSessaoEscolhida(atualizada);
        setRevisaoCronograma(value=>value+1);
      }
    });
  },[]);
  const iniciandoFocoRef=useRef(false);
  const inicioFocoGeracaoRef=useRef(0);
  const invalidarInicioFoco=useCallback(()=>{
    inicioFocoGeracaoRef.current++;
    iniciandoFocoRef.current=false;
  },[]);
  const cancelarInicioFoco=useCallback(()=>{
    invalidarInicioFoco();
    setIniciandoFoco(false);
  },[invalidarInicioFoco]);
  const [materias, setMaterias] = useState<Array<{ id: string; nome: string }>>([]);
  const [painelAberto, setPainelAberto] = useState(false);
  const [salvandoTempos, setSalvandoTempos] = useState(false);
  const [erroTempos, setErroTempos] = useState('');
  const [validarTempos, setValidarTempos] = useState(false);
  const salvandoTemposRef = useRef(false);
  const [modoAtivo, setModoAtivo] = useState<Modo>('focus');
  const [popupPosition, setPopupPosition] = useState<{ left: number; top: number } | null>(null);
  const [popupArrastando, setPopupArrastando] = useState(false);

  const popupRef = useRef<HTMLButtonElement | null>(null);
  const popupDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressPopupClickRef = useRef(false);
  const mensagemTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimaMensagemRef = useRef(0);

  useEffect(() => {
    if (pathname === '/pomodoro' && !loading && !usuario) router.push('/login');
  }, [usuario, loading, pathname, router]);

  useEffect(() => {
    if (pathname !== '/pomodoro' || !usuario || questionarioStatus !== 'concluido' || demonstracao) return;
    fetch('/api/cronograma').then((r) => r.json()).then((d) => {
      if (d.cronograma) {
        const sessoes = Array.isArray(d.cronograma?.sessoes)
          ? (d.cronograma.sessoes as Array<{ materia?: string | null; tipo?: string | null }>)
          : [];
        const nomesMaterias = sessoes
          .filter((s) => s.tipo == null || s.tipo === 'estudo' || s.tipo === 'revisao')
          .map((s) => s.materia)
          .filter((nome: unknown): nome is string => typeof nome === 'string' && nome.trim().length > 0);
        setMaterias(Array.from(new Set(nomesMaterias)).map((nome) => ({ id: nome, nome })));
      }
    }).catch(() => setMaterias([]));
  }, [pathname, usuario, questionarioStatus, demonstracao]);

  const handleSessaoConcluida = async (duracao: number) => {
    const usuarioFoco=usuarioFocoRef.current;
    if(!usuarioFoco||usuarioFoco!==usuario?.id)return;
    usuarioFocoRef.current=null;
    // This callback belongs only to a naturally completed focus, never to a
    // cancelled session or a finished break. The hook guards repeated effects.
    const vinculada=sessaoEscolhidaRef.current;
    try {
      await salvarRegistroPomodoro(usuarioFoco, {
        materia_nome: materiaNome || null,
        duracao_planejada: tempoFocoEfetivo,
        duracao_real: duracao,
        status: 'concluida',
      });
      window.dispatchEvent(new CustomEvent('caipo:foco-registrado', { detail: { usuarioId: usuarioFoco } }));
      notificarSucesso('Sessão de estudo concluída com sucesso!');
      if(vinculada){
        try {
          await sincronizarEstudo(vinculada,'concluido');
          setMensagemCronograma(`Pomodoro de ${vinculada.materia} registrado! Esta sessão foi concluída automaticamente. Aproveite o descanso antes do próximo estudo.`);
        } catch {
          setMensagemCronograma('O Pomodoro foi salvo, mas não foi possível sincronizar a conclusão do cronograma. Verifique sua conexão.');
          notificarErro('Não foi possível sincronizar a conclusão do cronograma.');
        }
        if(pathname==='/pomodoro'){
          setDataCronograma(vinculada.data_agendada??vinculada.data_original);
          setMostraCronograma(true);
        }
      }
    } catch {
      notificarErro('A sessão terminou, mas não foi possível salvar seu registro.');
    }
  };

  const handleSessaoInterrompida = async (duracao: number, motivo: string) => {
    cancelarInicioFoco();
    if (!usuario) return;
    const vinculada=sessaoEscolhidaRef.current;
    const progresso=vinculada?sincronizarEstudo(vinculada,'pendente').then(()=>true,()=>false):Promise.resolve(true);
    try {
      await salvarRegistroPomodoro(usuario.id, {
        materia_nome: materiaNome || null,
        duracao_planejada: tempoFocoEfetivo,
        duracao_real: duracao,
        status: 'interrompida',
        motivo_pausa: motivo,
      });
      notificarSucesso('Sessão encerrada e registrada com sucesso!');
    } catch {
      notificarErro('Não foi possível salvar o registro desta sessão.');
    }
    if(!await progresso)notificarErro('Não foi possível atualizar o cronograma após encerrar a sessão.');
  };

  const handlePausaConcluida = useCallback(() => {
    setModoAtivo('focus');
    if (pathname === '/pomodoro') {
      setDataCronograma(undefined);
      setMensagemCronograma('Descanso concluído! Escolha a próxima sessão de estudo.');
      setMostraCronograma(true);
      return false;
    }
    setMostraFimDescanso(true);
    return false;
  }, [pathname]);

  const pomodoro = usePomodoro({
    tempoFoco: tempoFocoEfetivo,
    tempoPausaCurta: config.tempo_pausa_curta,
    tempoPausaLonga: config.tempo_pausa_longa,
    sessoesAntesPausaLonga: config.sessoes_antes_pausa_longa,
    onSessaoConcluida: handleSessaoConcluida,
    onSessaoInterrompida: handleSessaoInterrompida,
    onPausaConcluida: handlePausaConcluida,
  });
  const { estado: pomodoroEstado, iniciado: pomodoroIniciado } = pomodoro;
  const ultimoAvisoFoco = useRef<{ usuario: string; fim: number | null; revisao: number } | null>(null);
  useEffect(() => {
    const conta = usuario?.id;
    if (!conta) return;
    const fim = pomodoro.focoTerminaEm;
    const anterior = ultimoAvisoFoco.current;
    const agora = Date.now();
    if (anterior?.usuario === conta && anterior.fim === fim) return;
    const revisao = Math.max(agora, (anterior?.revisao ?? 0) + 1);
    ultimoAvisoFoco.current = { usuario: conta, fim, revisao };
    // Leave a naturally completed alert for the worker, even after navigation.
    if (fim !== null || (anterior?.usuario === conta && anterior.fim !== null && anterior.fim > agora)) {
      void programarAvisoFoco(conta, fim, revisao).catch(() => {});
    }
  }, [pomodoro.focoTerminaEm, usuario?.id]);
  const emAndamento = pomodoro.iniciado || pomodoro.pausado;
  const ajustesBloqueados = emAndamento || iniciandoFoco;
  const porcentagemRestante = emAndamento
    ? Math.min(100, Math.max(0, pomodoro.tempoRestante / pomodoro.duracaoTotal * 100))
    : 100;
  const cicloAnel = `${pomodoro.estado}:${emAndamento}`;
  const bloqueiaConvite=!!usuario&&questionarioStatus==='concluido'&&(
    pomodoro.estado==='focus'&&(pomodoro.iniciado||pomodoro.pausado)
    ||pathname==='/pomodoro'&&(iniciandoFoco||mostraChecklist||mostraFinalizar||mostraAvisoFoco||mostraCronograma)
    ||mostraFimDescanso
  );
  useEffect(()=>{
    document.body.dataset.caipoFocoAtivo=String(bloqueiaConvite);
    window.dispatchEvent(new CustomEvent('caipo:foco-estado',{
      detail:{usuarioId:usuario?.id??null,ativo:bloqueiaConvite},
    }));
  },[bloqueiaConvite,usuario?.id]);
  useEffect(()=>()=>{
    delete document.body.dataset.caipoFocoAtivo;
    window.dispatchEvent(new CustomEvent('caipo:foco-estado',{detail:{usuarioId:null,ativo:false}}));
  },[]);
  useEffect(()=>{
    let cancelado=false;
    cicloAtivoRef.current=pomodoro.iniciado||pomodoro.pausado;
    if(!cicloAtivoRef.current&&configPendenteRef.current){
      const proxima=configPendenteRef.current;
      void Promise.resolve().then(()=>{if(!cancelado&&!cicloAtivoRef.current&&configPendenteRef.current===proxima){configPendenteRef.current=null;setConfig(proxima);}});
    }
    return()=>{cancelado=true;};
  },[pomodoro.iniciado,pomodoro.pausado]);
  useEffect(()=>{
    if(pathname!=='/pomodoro'||!usuario?.id||questionarioStatus!=='concluido')return;
    let pedido:AbortController|null=null,versao=0,desmontado=false;
    const atualizar=async()=>{
      pedido?.abort();pedido=new AbortController();const atual=pedido,num=++versao;
      try{
        const response=await fetch('/api/pomodoro/config',{cache:'no-store',signal:atual.signal});
        const data=await response.json();
        if(!response.ok||!data?.config||atual.signal.aborted||desmontado||num!==versao)return;
        const nova=normalizarConfig(data.config);
        if(cicloAtivoRef.current)configPendenteRef.current=nova;else setConfig(nova);
      }catch{/* Keep the running timer and current settings if refresh is unavailable. */}
    };
    const aoVoltar=()=>{if(document.visibilityState==='visible')void atualizar();};
    const aoAplicar=()=>{setRevisaoCronograma(v=>v+1);void atualizar();};
    void atualizar();window.addEventListener('focus',aoVoltar);window.addEventListener('caipo:acompanhamento-aplicado',aoAplicar);
    return()=>{desmontado=true;pedido?.abort();configPendenteRef.current=null;window.removeEventListener('focus',aoVoltar);window.removeEventListener('caipo:acompanhamento-aplicado',aoAplicar);};
  },[pathname,usuario?.id,questionarioStatus]);
  const finalizarPomodoro = pomodoro.finalizar;
  const resetarPomodoro= pomodoro.resetar;
  useEffect(()=>{
    let cancelado=false;
    void Promise.resolve().then(()=>{if(!cancelado)setIniciandoFoco(false);});
    return()=>{
      cancelado=true;
      invalidarInicioFoco();
    };
  },[pathname,usuario?.id,invalidarInicioFoco]);
  const usuarioAnteriorRef=useRef<string|undefined>(undefined);
  useEffect(()=>{
    const id=usuario?.id;
    if(usuarioAnteriorRef.current===id)return;
    usuarioAnteriorRef.current=id;usuarioFocoRef.current=null;sessaoEscolhidaRef.current=null;
    let cancelado=false;
    void Promise.resolve().then(()=>{if(!cancelado){configPendenteRef.current=null;setConfig(normalizarConfig({}));resetarPomodoro();setSessaoEscolhida(null);setMateriaNome('');setMostraCronograma(false);setMostraChecklist(false);}});
    return()=>{cancelado=true;};
  },[usuario?.id,resetarPomodoro]);

  useEffect(() => {
    if (pathname !== '/pomodoro' || questionarioStatus !== 'concluido' || !usuario?.id || !hoje || demonstracao) return;
    const controller = new AbortController();

    async function carregarPlano() {
      try {
        const response = await fetch('/api/cronograma/dia?data=' + hoje, { signal: controller.signal, cache: 'no-store' });
        const plano: CronogramaDia | null = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setPlanoDia(plano?.data === hoje && Array.isArray(plano.itens) ? plano : null);
      } catch {
        if (!controller.signal.aborted) setPlanoDia(null);
      } finally {
        if (!controller.signal.aborted) setDiaConsultado(consultaDia);
      }
    }

    void carregarPlano();
    return () => controller.abort();
  }, [pathname, usuario?.id, questionarioStatus, hoje, revisaoCronograma, consultaDia, demonstracao]);

  useEffect(() => {
    if (pathname !== '/pomodoro' || questionarioStatus !== 'concluido' || !usuario?.id || !hoje || demonstracao) return;
    const query = new URLSearchParams(window.location.search);
    const sessaoId = query.get('sessao');
    if (!sessaoId && query.get('cronograma') !== 'hoje') return;
    const controller = new AbortController();

    async function abrirSelecao() {
      if (cicloAtivoRef.current || iniciandoFocoRef.current) return;
      if (sessaoId) {
        try {
          const response = await fetch('/api/cronograma/dia?data=' + hoje, { signal: controller.signal, cache: 'no-store' });
          const plano: CronogramaDia | null = response.ok ? await response.json() : null;
          if (controller.signal.aborted || cicloAtivoRef.current || iniciandoFocoRef.current) return;
          const item = plano?.itens?.find(item => item.sessao_id === sessaoId && item.data_original === query.get('data') && item.disponivel && !item.atrasado && item.status !== 'concluido');
          if (item) {
            sessaoEscolhidaRef.current = item;
            setSessaoEscolhida(item);
            setMateriaNome(item.materia);
            setModoAtivo('focus');
            return;
          }
        } catch {
          if (controller.signal.aborted || cicloAtivoRef.current || iniciandoFocoRef.current) return;
        }
      }
      setMostraCronograma(true);
    }

    void Promise.resolve().then(() => { if (!controller.signal.aborted) void abrirSelecao(); });
    return () => controller.abort();
  }, [pathname, usuario?.id, questionarioStatus, hoje, demonstracao]);

  useEffect(() => {
    if (pathname !== '/pomodoro' || !pomodoroIniciado || pomodoroEstado !== 'focus') return;
    return registerFocusGuard(() => finalizarPomodoro('Perdi o foco ao sair do Pomodoro'));
  }, [pathname, pomodoroIniciado, pomodoroEstado, finalizarPomodoro, registerFocusGuard]);

  useEffect(() => {
    const estado = pomodoro.estado;
    if (estado === 'focus' || estado === 'pausa_curta' || estado === 'pausa_longa') {
      const timer = window.setTimeout(() => setModoAtivo(estado), 0);
      return () => window.clearTimeout(timer);
    }
  }, [pomodoro.estado]);

  useEffect(() => {
    if (!pomodoro.iniciado || pomodoro.estado !== 'focus') return;
    const minutosDecorridos = (tempoFocoEfetivo * 60 - pomodoro.tempoRestante) / 60;
    const bloco = Math.floor(minutosDecorridos / 5);
    if (bloco > 0 && bloco !== ultimaMensagemRef.current) {
      ultimaMensagemRef.current = bloco;
      setMensagemCaipo(MENSAGENS_MOTIVACIONAIS[(bloco - 1) % MENSAGENS_MOTIVACIONAIS.length]);
      if (mensagemTimerRef.current) clearTimeout(mensagemTimerRef.current);
      mensagemTimerRef.current = setTimeout(() => setMensagemCaipo(undefined), 3000);
    }
  }, [pomodoro.tempoRestante, pomodoro.iniciado, pomodoro.estado, tempoFocoEfetivo]);

  useEffect(
    () => () => {
      if (mensagemTimerRef.current) clearTimeout(mensagemTimerRef.current);
    },
    []
  );

  const checklistCompleto = checklistItems.every((i) => i.checked);

  const iniciarArrastePopup = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const left = popupPosition?.left ?? rect.left;
    const top = popupPosition?.top ?? rect.top;
    popupDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      left,
      top,
      moved: false,
    };
    setPopupPosition({ left, top });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const arrastarPopup = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = popupDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
    drag.moved = true;
    setPopupArrastando(true);

    const rect = popupRef.current?.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - (rect?.width ?? 200) - 8);
    const maxTop = Math.max(8, window.innerHeight - (rect?.height ?? 100) - 8);
    drag.left = Math.max(8, Math.min(maxLeft, event.clientX - drag.offsetX));
    drag.top = Math.max(8, Math.min(maxTop, event.clientY - drag.offsetY));
    setPopupPosition({ left: drag.left, top: drag.top });
  };

  const soltarPopup = (event: React.PointerEvent<HTMLButtonElement>, cancelar = false) => {
    const drag = popupDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    popupDragRef.current = null;
    setPopupArrastando(false);
    if (!drag.moved || cancelar) return;

    suppressPopupClickRef.current = true;
    window.setTimeout(() => {
      suppressPopupClickRef.current = false;
    }, 0);
    const rect = popupRef.current?.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - (rect?.width ?? 200) - 8);
    const maxTop = Math.max(8, window.innerHeight - (rect?.height ?? 100) - 8);
    const corners = [
      { left: 8, top: 8 },
      { left: maxLeft, top: 8 },
      { left: 8, top: maxTop },
      { left: maxLeft, top: maxTop },
    ];
    const cantoMaisProximo = corners.reduce((maisProximo, canto) => {
      const distancia = Math.hypot(canto.left - drag.left, canto.top - drag.top);
      const menorDistancia = Math.hypot(maisProximo.left - drag.left, maisProximo.top - drag.top);
      return distancia < menorDistancia ? canto : maisProximo;
    });
    setPopupPosition(cantoMaisProximo);
  };

  if (pathname !== '/pomodoro') {
    if (mostraFimDescanso && usuario) {
      return (
        <PainelDialogo
          titulo="Seu descanso terminou!"
          descricao="Volte ao Pomodoro para começar uma sessão de foco."
          fechar={() => setMostraFimDescanso(false)}
          className={painelStyles.decisao}
        >
          <div className={painelStyles.acoes}>
            <button type="button" className={`${painelStyles.botao} ${painelStyles.secundario}`}
              onClick={() => setMostraFimDescanso(false)}>Continuar aqui</button>
            <button type="button" className={`${painelStyles.botao} ${painelStyles.principal}`}
              onClick={() => {
                setMostraFimDescanso(false);
                router.push('/pomodoro');
              }}>Voltar ao Pomodoro</button>
          </div>
        </PainelDialogo>
      );
    }

    const emDescanso = pomodoroEstado === 'pausa_curta' || pomodoroEstado === 'pausa_longa';
    if (!usuario || !pomodoro.iniciado || !emDescanso) return null;
    const rotuloDescanso = MODOS[pomodoroEstado];

    return (
      <button
        ref={popupRef}
        type="button"
        className={styles.breakCard}
        data-arrastando={popupArrastando || undefined}
        onPointerDown={iniciarArrastePopup}
        onPointerMove={arrastarPopup}
        onPointerUp={soltarPopup}
        onPointerCancel={(event) => soltarPopup(event, true)}
        onClick={() => {
          if (suppressPopupClickRef.current) {
            suppressPopupClickRef.current = false;
            return;
          }
          router.push('/pomodoro');
        }}
        aria-label={`Abrir Pomodoro. ${rotuloDescanso}${pomodoro.pausado ? ', em espera' : ''}, ${pomodoro.tempoFormatado} restantes`}
        style={popupPosition ? { ...popupPosition, right: 'auto', bottom: 'auto' } : undefined}
      >
        <span className={styles.breakRing} aria-hidden="true">
          <AnelPomodoro restante={porcentagemRestante} ciclo={cicloAnel} />
          <Image src="/estudo/pomodoro-clock.svg" alt="" width={17} height={17} unoptimized />
        </span>
        <span className={styles.breakDetails}>
          <span className={styles.breakLabel}>{rotuloDescanso}{pomodoro.pausado ? ' · Em espera' : ''}</span>
          <strong className={styles.breakTime}>{pomodoro.tempoFormatado}</strong>
          <span className={styles.breakLink}>Voltar ao Pomodoro <span aria-hidden="true">→</span></span>
        </span>
      </button>
    );
  }

  const iniciarFoco = async (retomar=false) => {
    if(iniciandoFocoRef.current)return;
    const geracao=++inicioFocoGeracaoRef.current;
    iniciandoFocoRef.current=true;setIniciandoFoco(true);
    try{
      const selecionada=sessaoEscolhidaRef.current;
      if(selecionada)await sincronizarEstudo(selecionada,'em_andamento');
      if(geracao!==inicioFocoGeracaoRef.current)return;
      if(retomar)pomodoro.retomar();else{
        usuarioFocoRef.current=usuario?.id??null;
        pomodoro.iniciar('focus',selecionada?duracaoSessaoCronograma(selecionada):config.tempo_foco);
      }
    }catch(error){
      if(geracao!==inicioFocoGeracaoRef.current)return;
      setMensagemCronograma(error instanceof Error?error.message:'Não foi possível iniciar esta sessão.');
      setMostraCronograma(true);
    }finally{if(geracao===inicioFocoGeracaoRef.current){iniciandoFocoRef.current=false;setIniciandoFoco(false);}}
  };
  const pausarPomodoro = () => {
    pomodoro.pausar();
    const selecionada=sessaoEscolhidaRef.current;
    if(pomodoro.estado==='focus'&&selecionada)void sincronizarEstudo(selecionada,'pendente').catch(()=>notificarErro('Não foi possível atualizar a pausa no cronograma.'));
  };
  const retomarPomodoro = () => {
    if(pomodoro.estado==='focus')void iniciarFoco(true);else pomodoro.retomar();
  };
  const prepararFoco = () => {
    if(!checklistCompleto)setMostraChecklist(true);
    else void iniciarFoco();
  };
  const handleIniciarClick = () => {
    ultimaMensagemRef.current = 0;

    if (modoAtivo === 'pausa_curta' || modoAtivo === 'pausa_longa') {
      pomodoro.iniciar();
      return;
    }

    if (sessaoEscolhidaRef.current?.status === 'concluido') {
      sessaoEscolhidaRef.current = null;
      setSessaoEscolhida(null);
      setMateriaNome('');
    }
    prepararFoco();
  };

  const handleChecklistConfirmar = () => {
    if (!checklistCompleto) return;
    setMostraChecklist(false);
    ultimaMensagemRef.current = 0;
    void iniciarFoco();
  };

  const aplicarModo = (modo: Modo) => {
    cancelarInicioFoco();
    const modoDescanso = modo === 'pausa_curta' || modo === 'pausa_longa';
    const focoAindaNaoConcluido = pomodoro.estado === 'focus'
      || (pomodoro.estado === 'idle' && modoAtivo === 'focus');

    if (modoDescanso && focoAindaNaoConcluido) {
      setModoPendente(modo);
      setMostraAvisoFoco(true);
      return;
    }

    if (pomodoro.iniciado || pomodoro.pausado) {
      setModoPendente(modo);
      setMostraFinalizar(true);
      return;
    }

    setModoAtivo(modo);
    pomodoro.definirModo(modo);
  };

  const continuarSemConcluirFoco = () => {
    const modo = modoPendente;
    setMostraAvisoFoco(false);
    setModoPendente(null);
    if (!modo) return;

    if (pomodoro.iniciado || pomodoro.pausado) {
      pomodoro.finalizar('Descanso iniciado sem concluir o foco');
    }
    setModoAtivo(modo);
    pomodoro.definirModo(modo);
  };

  const fecharAjustes = () => {
    if (!salvandoTemposRef.current) setPainelAberto(false);
  };

  const ajustarMinutos = (campo: CampoPomodoro, incremento: number) => {
    setRascunhosTempo(anteriores => ({
      ...anteriores,
      [campo]: String(limitarTempo(campo, Number(anteriores[campo] || config[campo]) + incremento)),
    }));
  };

  const salvarAjustes = async () => {
    if (salvandoTemposRef.current) return;
    if (ajustesBloqueados || cicloAtivoRef.current || iniciandoFocoRef.current) {
      setErroTempos(MENSAGEM_TEMPOS_BLOQUEADOS);
      return;
    }
    setErroTempos('');
    const alterados = CAMPOS_TEMPO.filter(({ campo }) =>
      rascunhosTempo[campo] !== undefined && !(campo === 'tempo_foco' && sessaoEscolhida));
    const invalido = alterados.find(({ campo }) => erroDeDuracao(campo, rascunhosTempo[campo] ?? config[campo]));
    if (invalido) {
      setValidarTempos(true);
      document.getElementById(idCampoTempo(invalido.campo))?.focus();
      return;
    }
    const ajustes = Object.fromEntries(alterados.map(({ campo }) => [campo, Number(rascunhosTempo[campo])]));

    if (!Object.keys(ajustes).length) {
      fecharAjustes();
      return;
    }

    salvandoTemposRef.current = true;
    setSalvandoTempos(true);
    try {
      const response = await fetch('/api/pomodoro/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ajustes),
      });
      const resultado = await response.json().catch(() => null);
      if (!response.ok || resultado?.success !== true) throw new Error('Não foi possível salvar os tempos. Tente novamente.');
      if (cicloAtivoRef.current) {
        configPendenteRef.current = { ...(configPendenteRef.current ?? config), ...ajustes };
      } else {
        setConfig(anterior => ({ ...anterior, ...ajustes }));
      }
      setPainelAberto(false);
    } catch {
      setErroTempos('Não foi possível salvar os tempos. Tente novamente.');
    } finally {
      salvandoTemposRef.current = false;
      setSalvandoTempos(false);
    }
  };

  if (loading || !usuario || questionarioStatus === 'loading') return <SkeletonPagina pagina="pomodoro" />;

  if (questionarioStatus === 'erro')
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div role="alert" style={{ color: 'var(--caipo-text, #111e46)', textAlign: 'center' }}>
          <p>Não foi possível verificar se você concluiu o questionário.</p>
          <button onClick={() => void refreshQuestionario()} style={{ marginTop: 16, padding: '12px 20px', border: 0, borderRadius: 10, background: '#FFDE68', color: '#091541', fontWeight: 600, cursor: 'pointer' }}>Tentar novamente</button>
        </div>
      </div>
    );

  if (questionarioStatus === 'pendente')
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div style={{ width: '100%', maxWidth: 440, padding: 28, borderRadius: 20, background: 'linear-gradient(156deg, #2864B8 0%, #173B78 100%)', color: 'white', textAlign: 'center', boxShadow: SOMBRA_CARD }}>
          <h1 style={{ color: '#FFDE68', fontSize: 26, fontWeight: 600, marginBottom: 16 }}>Questionário necessário</h1>
          <p style={{ fontWeight: 600, lineHeight: '24px', marginBottom: 24 }}>Responda ao questionário para usar o Pomodoro.</p>
          <button onClick={() => router.push('/questionario')} style={{ padding: '14px 28px', border: 0, borderRadius: 10, background: '#FFDE68', color: '#091541', fontWeight: 600, cursor: 'pointer' }}>Ir para Questionário</button>
        </div>
      </div>
    );

  const modoExibido = pomodoroEstado === 'idle' || pomodoroEstado === 'checklist' ? modoAtivo : pomodoroEstado;
  const emFoco = modoExibido === 'focus';
  const planoExibido = demonstracao && hoje ? cronogramaDiaTutorial(hoje) : planoDia;
  const itensDia = planoExibido?.data === hoje ? planoExibido?.itens.filter(item => item.disponivel) ?? [] : [];
  const proximaSessao = itensDia.find(item => item.disponivel && !item.atrasado && item.status !== 'concluido');
  const assunto = emFoco ? materiaNome || 'Estudo livre' : MODOS[modoExibido];
  const emExemplo = demonstracao && !emAndamento;
  const tempoExibido = emExemplo ? '25:00' : pomodoro.tempoFormatado;
  const temposExibidos = emExemplo ? CONFIG_POMODORO_PADRAO : config;
  const focosPorCiclo = temposExibidos.sessoes_antes_pausa_longa;
  const concluidos = emExemplo ? 0 : Math.min(pomodoro.focosConcluidos, focosPorCiclo);
  const cicloCompleto = concluidos === focosPorCiclo;
  const proximaPausaLonga = concluidos + 1 >= focosPorCiclo;
  const proximaPausa = proximaPausaLonga ? `Pausa longa de ${temposExibidos.tempo_pausa_longa} min`
    : `Pausa curta de ${temposExibidos.tempo_pausa_curta} min`;
  const proximoPasso = emFoco ? `Depois do foco · ${proximaPausa}`
    : cicloCompleto ? 'Depois da pausa · Novo ciclo' : `Depois da pausa · Foco ${concluidos + 1} de ${focosPorCiclo}`;
  const descricao = pomodoro.pausado ? (emFoco ? 'Sessão pausada' : 'Descanso pausado')
    : emAndamento ? (emFoco ? 'Em andamento' : 'Descanso em andamento')
    : emFoco ? (sessaoEscolhida ? legendaSessao(sessaoEscolhida) : 'Sessão de foco') : 'Tempo de descanso';
  const acao = pomodoro.pausado ? 'Retomar'
    : emAndamento ? 'Pausar'
    : !emFoco ? 'Começar pausa' : sessaoEscolhida ? 'Começar foco' : 'Começar';

  const abrirCronograma = () => {
    setDataCronograma(undefined);
    setMensagemCronograma('');
    setMostraCronograma(true);
  };

  const encerrar = () => {
    const inicioPendente = iniciandoFocoRef.current;
    cancelarInicioFoco();
    if (inicioPendente && sessaoEscolhidaRef.current) {
      void sincronizarEstudo(sessaoEscolhidaRef.current, 'pendente').catch(() => notificarErro('Não foi possível atualizar o cronograma.'));
    }
    setMostraFinalizar(true);
  };

  const executarAcao = () => {
    if (pomodoro.pausado) retomarPomodoro();
    else if (emAndamento) pausarPomodoro();
    else handleIniciarClick();
  };

  const voltarAoFoco = () => {
    if (sessaoEscolhidaRef.current?.status === 'concluido') {
      sessaoEscolhidaRef.current = null;
      setSessaoEscolhida(null);
      setMateriaNome('');
    }
    pomodoro.definirModo('focus');
    setModoAtivo('focus');
  };

  return (
    <div className={`${styles.page} caipo-content-in`} inert={demonstracao}>
      <section className={styles.timer} data-tutorial="pomodoro-painel" aria-labelledby="pomodoro-titulo">
        <h1 id="pomodoro-titulo">Pomodoro</h1>
        <div className={styles.modes} data-tutorial="pomodoro-modos" role="group" aria-label="Modo do Pomodoro">
          {(Object.keys(MODOS) as Modo[]).map(modo => (
            <button key={modo} type="button" aria-pressed={modoExibido === modo} onClick={() => { if (modoExibido !== modo) aplicarModo(modo); }}>{MODOS[modo]}</button>
          ))}
        </div>
        <div className={styles.clock}>
          <div className={styles.display} data-tutorial="pomodoro-relogio">
            <div className={styles.subject}>{assunto}</div>
            <div className={styles.dial} data-descanso={!emFoco || undefined}>
              <AnelPomodoro restante={porcentagemRestante} ciclo={cicloAnel} />
              <div className={styles.dialText}>
                <div className={styles.time} data-longo={tempoExibido.length > 5 || undefined} role="timer" aria-label="Tempo restante">{tempoExibido}</div>
                <div className={styles.timerStatus}>{descricao}</div>
              </div>
            </div>
            <div className={styles.cycle}>
              <div className={styles.cycleMarks} aria-hidden="true">
                {Array.from({ length: focosPorCiclo }, (_, indice) => {
                  const estado = indice < concluidos ? 'concluido' : emFoco && indice === concluidos ? 'atual' : 'pendente';
                  return <span className={styles.cycleMark} key={indice} data-estado={estado} />;
                })}
              </div>
              <p className={styles.cycleCount} role="status">
                {cicloCompleto && 'Ciclo completo · '}{concluidos} de {focosPorCiclo} focos concluídos
              </p>
              <p className={styles.cycleNext}>{proximoPasso}</p>
            </div>
          </div>
          <div className={styles.controls} data-tutorial="pomodoro-controles">
            <button className={styles.mainButton} type="button" disabled={iniciandoFoco} onClick={executarAcao}>
              <span className={styles.actionIcon} aria-hidden="true">
                <Image src={acao === 'Pausar' ? '/estudo/pomodoro-pause-bg.svg' : '/estudo/pomodoro-start-bg.svg'} alt="" width={87} height={87} loading="eager" unoptimized />
                <Image src={acao === 'Pausar' ? '/estudo/pomodoro-pause.svg' : '/estudo/pomodoro-start.svg'} alt="" width={35} height={35} loading="eager" unoptimized />
              </span>
              <span>{acao}</span>
            </button>
            <div className={styles.utilityButtons}>
              {emAndamento && (
                <button type="button" className={dialogStyles.secondary} onClick={emFoco ? encerrar : voltarAoFoco}>
                  {emFoco ? 'Encerrar' : 'Voltar ao foco'}
                </button>
              )}
              <button type="button" className={styles.settings} data-tutorial="pomodoro-configuracoes" disabled={ajustesBloqueados}
                title={ajustesBloqueados ? MENSAGEM_TEMPOS_BLOQUEADOS : undefined}
                onClick={() => { setRascunhosTempo({}); setErroTempos(''); setValidarTempos(false); setPainelAberto(true); }}>Ajustar tempos</button>
            </div>
            {mensagemCaipo && <p className={styles.notice} role="status">{mensagemCaipo}</p>}
          </div>
        </div>
      </section>
      <div className={styles.scheduleColumn} data-tutorial="pomodoro-cronograma">
        <button className={styles.choose} type="button" onClick={abrirCronograma}>Escolher sessão</button>
        <section className={styles.schedule} aria-labelledby="pomodoro-cronograma-titulo">
          <h2 id="pomodoro-cronograma-titulo">Cronograma do dia</h2>
          {dataLocal && <p>{dataLocal.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', '')}</p>}
          {itensDia.length ? (
            <ul className={styles.scheduleList}>
              {itensDia.map(item => {
                const atual = sessaoEscolhida && chaveEstudo(item) === chaveEstudo(sessaoEscolhida);
                const status = item.status === 'concluido' ? 'Concluída' : atual && emFoco && emAndamento
                  ? pomodoro.pausado ? 'Pausada' : 'Em foco'
                  : item === proximaSessao ? 'A seguir' : item.status === 'reagendado' ? 'Reagendada' : 'Planejada';
                return (
                  <li key={chaveEstudo(item)} data-status={status}>
                    <time>{item.horario_inicio.slice(0,5)}<span>–{item.horario_fim.slice(0,5)}</span></time>
                    <div><strong>{item.materia}</strong><small>{legendaSessao(item)} · {status}</small></div>
                    <span className={styles.scheduleStatus}>{status}</span>
                  </li>
                );
              })}
            </ul>
          ) : (!hoje || diaConsultado !== consultaDia) ? <Spinner label="Consultando cronograma do dia" />
            : <p className={styles.empty}>Sem sessões planejadas.</p>}
          <button className={styles.week} type="button" onClick={() => requestNavigation(() => router.push('/cronograma'))}><span>Abrir o cronograma</span><span>Ver a semana</span> →</button>
        </section>
      </div>

      {painelAberto && (
        <PomodoroDialog id="pomodoro-ajustes" titulo="Ajustar tempos" onClose={fecharAjustes}>
          <p className={dialogStyles.description}>Estes tempos valem para o estudo livre e para os descansos.</p>
          <form noValidate onSubmit={event => { event.preventDefault(); void salvarAjustes(); }}>
            <fieldset className={styles.configFields} disabled={salvandoTempos || ajustesBloqueados}>
              {CAMPOS_TEMPO.map(({ campo, label }) => {
                const vinculado = campo === 'tempo_foco' && Boolean(sessaoEscolhida);
                const valor = vinculado ? tempoFocoEfetivo : rascunhosTempo[campo] ?? config[campo];
                const { min, max } = LIMITES_POMODORO[campo];
                const id = idCampoTempo(campo);
                const nome = label.toLowerCase();
                const erro = validarTempos && !vinculado ? erroDeDuracao(campo, valor) : '';
                return (
                  <div key={campo} className={styles.configField}>
                    <label htmlFor={id}>{label}</label>
                    <div className={styles.configStepper} data-vinculado={vinculado || undefined} data-invalido={erro ? true : undefined}>
                      {!vinculado && (
                        <button type="button" aria-label={`Diminuir tempo de ${nome}`}
                          disabled={valor !== '' && Number(valor) <= min} onClick={() => ajustarMinutos(campo, -1)}>−</button>
                      )}
                      <label className={styles.configValue} htmlFor={id}>
                        <input id={id} type="number" inputMode="numeric" min={vinculado ? undefined : min}
                          max={vinculado ? undefined : max} step={1} required={!vinculado} readOnly={vinculado}
                          aria-label={label + ' em minutos'} aria-describedby={id + '-ajuda'} aria-invalid={erro ? true : undefined} value={valor}
                          onFocus={event => { if (!vinculado) event.currentTarget.select(); }}
                          onChange={event => {
                            const minutos = event.target.value;
                            setRascunhosTempo(prev => ({ ...prev, [campo]: minutos }));
                          }} />
                        <span aria-hidden="true">min</span>
                      </label>
                      {!vinculado && (
                        <button type="button" aria-label={`Aumentar tempo de ${nome}`}
                          disabled={valor !== '' && Number(valor) >= max} onClick={() => ajustarMinutos(campo, 1)}>+</button>
                      )}
                    </div>
                    <small id={id + '-ajuda'} className={erro ? styles.configFieldError : undefined} role={erro ? 'alert' : undefined}>
                      {erro || (vinculado ? 'Definido pelo cronograma' : `${min} a ${max} min`)}
                    </small>
                  </div>
                );
              })}
            </fieldset>
            {erroTempos && <p className={dialogStyles.description} role="alert">{erroTempos}</p>}
            <div className={dialogStyles.actions}>
              <button className={dialogStyles.secondary} type="button" disabled={salvandoTempos} onClick={fecharAjustes}>Cancelar</button>
              <button className={dialogStyles.primary} type="submit" disabled={salvandoTempos || ajustesBloqueados}>{salvandoTempos ? 'Salvando...' : 'Salvar tempos'}</button>
            </div>
          </form>
        </PomodoroDialog>
      )}

      <CronogramaDoDia
        aberto={mostraCronograma}
        sessaoEmFoco={pomodoro.iniciado && !pomodoro.pausado && pomodoro.estado === 'focus' ? sessaoEscolhida : null}
        revisao={revisaoCronograma}
        sessaoPausada={pomodoro.pausado && pomodoro.estado === 'focus' ? sessaoEscolhida : null}
        bloqueado={iniciandoFoco || (emAndamento && pomodoro.estado === 'focus')}
        mensagem={mensagemCronograma}
        dataReferencia={dataCronograma}
        onClose={() => { setMostraCronograma(false); setRevisaoCronograma(value => value + 1); }}
        onEscolher={item => {
          if (iniciandoFoco || (emAndamento && pomodoro.estado === 'focus')) return;
          pomodoro.definirModo('focus');
          setModoAtivo('focus');
          sessaoEscolhidaRef.current = item;
          setSessaoEscolhida(item);
          setMateriaNome(item?.materia ?? '');
          setMostraCronograma(false);
          setRevisaoCronograma(value => value + 1);
        }}
      />

      {mostraChecklist && (
        <PomodoroDialog id="pomodoro-preparar" titulo="Antes de começar" onClose={() => setMostraChecklist(false)}>
          <p className={dialogStyles.description}>Confira se está tudo pronto para o foco.</p>
          {!sessaoEscolhida && materias.length > 0 && (
            <label className={styles.checklistSelect}>Matéria (opcional)
              <select value={materiaNome} onChange={event => setMateriaNome(event.target.value)}>
                <option value="">Estudo livre</option>
                {materias.map(materia => <option key={materia.id} value={materia.nome}>{materia.nome}</option>)}
              </select>
            </label>
          )}
          <div className={styles.checklist}>
            {checklistItems.map(item => (
              <label key={item.id}>
                <input type="checkbox" checked={item.checked} onChange={event => setChecklistItems(prev => prev.map(i => i.id === item.id ? { ...i, checked: event.target.checked } : i))} />
                {item.texto}
              </label>
            ))}
          </div>
          <div className={dialogStyles.actions}>
            <button className={dialogStyles.secondary} type="button" onClick={() => setMostraChecklist(false)}>Cancelar</button>
            <button className={dialogStyles.primary} type="button" disabled={!checklistCompleto} onClick={handleChecklistConfirmar}>Começar foco</button>
          </div>
        </PomodoroDialog>
      )}

      {mostraAvisoFoco && (
        <PomodoroDialog id="pomodoro-aviso" titulo="Faça uma sessão de foco primeiro" onClose={() => { setMostraAvisoFoco(false); setModoPendente(null); }}>
          <p className={dialogStyles.description}>O descanso normalmente vem depois do foco. Você também pode iniciar o descanso agora.</p>
          <div className={dialogStyles.actions}>
            <button type="button" className={dialogStyles.secondary} onClick={() => { setMostraAvisoFoco(false); setModoPendente(null); }}>Voltar ao foco</button>
            <button type="button" className={dialogStyles.primary} onClick={continuarSemConcluirFoco}>Começar pausa</button>
          </div>
        </PomodoroDialog>
      )}

      {mostraFinalizar && (
        <PomodoroDialog id="pomodoro-encerrar" titulo="Encerrar a sessão?" onClose={() => { setMostraFinalizar(false); setModoPendente(null); }}>
          <p className={dialogStyles.description}>Você pode voltar para continuar com o tempo restante.</p>
          <div className={dialogStyles.actions}>
            <button type="button" className={dialogStyles.secondary} onClick={() => { setMostraFinalizar(false); setModoPendente(null); }}>Retomar</button>
            <button type="button" className={dialogStyles.primary} onClick={() => {
              setMostraFinalizar(false);
              const proximoModo = modoPendente;
              setModoPendente(null);
              pomodoro.finalizar('Encerrado pelo usuário');
              if (proximoModo) {
                setModoAtivo(proximoModo);
                pomodoro.definirModo(proximoModo);
              }
            }}>Encerrar sessão</button>
          </div>
        </PomodoroDialog>
      )}
    </div>
  );
}
