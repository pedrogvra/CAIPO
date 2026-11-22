'use client';

import { Spinner } from '@/components/layout/Carregamento';

import { useCallback,useEffect,useRef,useState } from 'react';
import Link from 'next/link';
import { useDataLocal } from '@/hooks/useDataLocal';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { atualizarEstudo,chaveEstudo,dataLocalIso,STATUS_ESTUDO,type CronogramaDia,type ItemEstudoDia } from '@/lib/cronograma-acompanhamento';
import styles from './CronogramaDoDia.module.css';
import dialogStyles from '@/components/cronograma/StudyDialog.module.css';

interface Props { aberto:boolean; bloqueado:boolean; mensagem?:string; dataReferencia?:string; revisao?:number; sessaoPausada?:ItemEstudoDia|null; sessaoEmFoco?:ItemEstudoDia|null; onClose:()=>void; onEscolher:(item:ItemEstudoDia|null)=>void }
const mostrarData=(data:string)=>new Date(`${data}T12:00:00`).toLocaleDateString('pt-BR');

export default function CronogramaDoDia({aberto,bloqueado,mensagem,dataReferencia,revisao,sessaoPausada,sessaoEmFoco,onClose,onEscolher}:Props){
  const dialog=useRef<HTMLDialogElement>(null),lock=useRef(false);
  const dataLocal=useDataLocal();const hoje=dataLocal?dataLocalIso(dataLocal):null;
  const data=dataReferencia??hoje;
  const diaAnterior=!!data&&!!hoje&&data<hoje;
  const dataExibida=data?new Date(`${data}T12:00:00`):null;
  const {notificarSucesso}=useNotificacao();
  const [plano,setPlano]=useState<CronogramaDia|null>(null),[carregando,setCarregando]=useState(true),[erro,setErro]=useState(''),[salvando,setSalvando]=useState(false);
  const [selecao, setSelecao] = useState<string | null>(null);
  const [reagendar,setReagendar]=useState<ItemEstudoDia|null>(null),[destino,setDestino]=useState(''),[inicio,setInicio]=useState(''),[fim,setFim]=useState('');
  const carregar=useCallback(async(signal?:AbortSignal)=>{
    if(!data)return;
    setCarregando(true);setErro('');setPlano(null);
    try{
      const response=await fetch(`/api/cronograma/dia?data=${data}`,{cache:'no-store',signal});const value=await response.json().catch(()=>null);
      if(!response.ok||value?.data!==data||!Array.isArray(value.itens))throw new Error('Não foi possível carregar o cronograma do dia.');
      if(!signal?.aborted)setPlano(value);
    }catch{if(!signal?.aborted)setErro('Não foi possível carregar o cronograma do dia. Tente novamente.');}
    finally{if(!signal?.aborted)setCarregando(false);}
  },[data,setCarregando,setErro,setPlano]);
  useEffect(()=>{
    if(aberto&&!dialog.current?.open)dialog.current?.showModal();
    if(!aberto&&dialog.current?.open)dialog.current.close();
    if(!aberto)return;
    const controller=new AbortController();void Promise.resolve().then(()=>{if(!controller.signal.aborted){setReagendar(null);setSelecao(null);void carregar(controller.signal);}});
    return()=>controller.abort();
  },[aberto,carregar,revisao]);
  const salvar=async(item:ItemEstudoDia)=>{
    if(lock.current||bloqueado)return;lock.current=true;setSalvando(true);setErro('');
    try{
      await atualizarEstudo(item,'reagendado',{data_agendada:destino,horario_inicio:inicio,horario_fim:fim});
      setReagendar(null);notificarSucesso('Sessão reagendada com sucesso!');
      await carregar();
    }catch(error){setErro(error instanceof Error?error.message:'Não foi possível salvar.');}
    finally{lock.current=false;setSalvando(false);}
  };
  const podeSelecionar = (item: ItemEstudoDia) => !bloqueado && !salvando && item.disponivel && !diaAnterior && !item.atrasado && item.status !== 'concluido';
  const selecionavel = plano?.itens.find(item => chaveEstudo(item) === selecao && podeSelecionar(item)) ?? plano?.itens.find(podeSelecionar);

  return (
    <dialog ref={dialog} className={dialogStyles.dialog + ' ' + styles.dialog} aria-labelledby="cronograma-dia-titulo" onCancel={event => { event.preventDefault(); if (!lock.current) onClose(); }}>
      <header className={dialogStyles.heading}>
        <h2 id="cronograma-dia-titulo">{diaAnterior ? 'Seu estudo do dia anterior' : 'Escolher sessão'}</h2>
        <button className={dialogStyles.close} type="button" aria-label="Fechar cronograma do dia" disabled={salvando} onClick={onClose} />
      </header>
      <p className={dialogStyles.description}>O tempo de foco vem da duração do bloco no cronograma.</p>
      {diaAnterior && <p className={styles.notice}>{dataExibida?.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
      {mensagem && <p className={styles.notice} role="status">{mensagem}</p>}
      {bloqueado && <p className={styles.notice}>{sessaoPausada ? 'Seu foco está pausado.' : 'Seu foco está em andamento.'} Encerre o foco antes de trocar de sessão ou reagendar.</p>}
      {carregando ? <Spinner label="Consultando cronograma do dia" /> : !plano ? (
        <div><p role="alert">{erro}</p><button className={dialogStyles.secondary} type="button" onClick={() => void carregar()}>Tentar novamente</button></div>
      ) : (
        <>
          {plano.itens.length === 0 && (
            <div className={styles.empty}>
              <h3>Sem sessões planejadas.</h3>
              {!plano.nome && <Link href="/cronograma" onClick={onClose}>Criar meu cronograma</Link>}
            </div>
          )}
          <div className={styles.list}>
            {plano.itens.map(item => {
              const key = chaveEstudo(item);
              const adiado = !item.disponivel && !item.atrasado;
              const status = sessaoPausada && chaveEstudo(sessaoPausada) === key ? 'pausado' : sessaoEmFoco && chaveEstudo(sessaoEmFoco) === key ? 'em_andamento' : item.status === 'em_andamento' ? 'pendente' : item.status;
              const ativo = selecionavel === item;
              const rotulo = status === 'pausado' ? 'Pausada' : adiado ? 'Reagendada' : status === 'concluido' ? 'Concluída' : ativo ? 'A seguir' : status === 'pendente' ? 'Planejada' : STATUS_ESTUDO[status];
              return (
                <article className={styles.item} data-active={ativo} key={key}>
                  <button type="button" className={styles.session} aria-pressed={ativo} aria-disabled={!podeSelecionar(item)} onClick={() => { if (podeSelecionar(item)) setSelecao(key); }}>
                    <strong>{item.materia}</strong>
                    <small>{item.horario_inicio.slice(0, 5)}–{item.horario_fim.slice(0, 5)} · {item.tipo === 'revisao' ? 'Revisão' : 'Sessão de estudo'}</small>
                    <span className={styles.status} data-status={adiado ? 'reagendado' : status}>{rotulo}</span>
                  </button>
                  {item.atrasado && <p className={styles.detail}>Estudo de {mostrarData(item.data_agendada ?? item.data_original)}. Reagende para continuar em outro horário.</p>}
                  {item.data_agendada && <p className={styles.detail}>{adiado ? 'Programado para ' + mostrarData(item.data_agendada) + '.' : 'Reagendado de ' + mostrarData(item.data_original) + '.'}</p>}
                  {!bloqueado && item.status !== 'concluido' && (
                    <button type="button" className={styles.rescheduleToggle} disabled={salvando} onClick={() => {
                      setReagendar(item);
                      setDestino(item.data_agendada ?? data ?? '');
                      setInicio(item.horario_inicio);
                      setFim(item.horario_fim);
                      setErro('');
                    }}>Reagendar</button>
                  )}
                  {reagendar && chaveEstudo(reagendar) === key && (
                    <form className={styles.reschedule} onSubmit={event => { event.preventDefault(); void salvar(item); }}>
                      <p>Altere apenas esta sessão. As próximas semanas continuam iguais.</p>
                      <label>Nova data<input type="date" required min={hoje ?? undefined} value={destino} onChange={event => setDestino(event.target.value)} disabled={salvando} /></label>
                      <div className={styles.times}>
                        <label>Início<input type="time" required value={inicio} onChange={event => setInicio(event.target.value)} disabled={salvando} /></label>
                        <label>Fim<input type="time" required value={fim} onChange={event => setFim(event.target.value)} disabled={salvando} /></label>
                      </div>
                      <div className={styles.actions}>
                        <button className={dialogStyles.primary} type="submit" disabled={salvando}>{salvando ? 'Salvando...' : 'Confirmar reagendamento'}</button>
                        <button type="button" className={dialogStyles.secondary} disabled={salvando} onClick={() => setReagendar(null)}>Cancelar reagendamento</button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {erro && plano && <p className={styles.error} role="alert">{erro}</p>}
      <div className={dialogStyles.actions}>
        <button type="button" className={dialogStyles.secondary} disabled={salvando} onClick={bloqueado ? onClose : () => onEscolher(null)}>{bloqueado ? 'Voltar ao Pomodoro' : 'Voltar ao foco livre'}</button>
        {selecionavel && <button type="button" className={dialogStyles.primary} disabled={salvando} onClick={() => onEscolher(selecionavel)}>Selecionar {selecionavel.materia}</button>}
      </div>
    </dialog>
  );
}
