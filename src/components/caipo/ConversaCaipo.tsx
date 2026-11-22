'use client';

import { BlocoSkeleton, SkeletonConteudo } from '@/components/layout/Carregamento';

import { Fragment,useCallback,useEffect,useRef,useState } from 'react';
import Image from 'next/image';
import { obterPergunta } from '@/services/caipo/conversa';
import { contextoDoCronograma,prepararConversa,responderEstado } from '@/lib/caipo-conversa-estado';
import { lerConversa,salvarConversa,limparConversa,type EstadoConversa } from '@/lib/caipo-conversa-storage';
import { dataLocalIso } from '@/lib/cronograma-acompanhamento';
import { useDataLocal } from '@/hooks/useDataLocal';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import styles from './ConversaCaipo.module.css';

interface Props { aberto:boolean; onClose:()=>void; usuario:{id:string;nome:string} }
const formatarDia=(dia:string)=>new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'});

export default function ConversaCaipo({aberto,onClose,usuario}:Props){
  const dataLocal=useDataLocal(),diaAtual=dataLocal?dataLocalIso(dataLocal):null;
  const {theme}=useCaipoTheme();
  const sufixoIcone=theme==='dark'?'-escuro':'';
  const dialog=useRef<HTMLDialogElement>(null),log=useRef<HTMLDivElement>(null),opcoes=useRef<HTMLDivElement>(null);
  const controleOpcoes=useRef<HTMLButtonElement>(null);
  const atual=useRef<EstadoConversa|null>(null),ultimaResposta=useRef<number|null>(null),focarOpcoes=useRef(false);
  const geracao=useRef(0);
  const gravado=useRef(true),respondendo=useRef(false),entregando=useRef(false);
  const cancelarPedidos=useCallback(()=>{geracao.current++;},[]);
  const [estado,setEstado]=useState<EstadoConversa|null>(null),[carregando,setCarregando]=useState(true);
  const [erro,setErro]=useState(''),[salvo,setSalvo]=useState(true),[confirmandoLimpeza,setConfirmandoLimpeza]=useState(false);
  const [animadas,setAnimadas]=useState<string[]>([]);
  const [entrega,setEntrega]=useState<{ids:string[];visiveis:number}|null>(null);
  const [opcoesRecolhidas,setOpcoesRecolhidas]=useState(false);
  const aplicar=useCallback((novo:EstadoConversa,sequenciar=false)=>{
    const anteriores=new Set(atual.current?.mensagens.map(m=>m.id));
    const novas=novo.mensagens.filter(m=>!anteriores.has(m.id)).slice(-3).map(m=>m.id);
    setAnimadas(novas);
    entregando.current=sequenciar&&novas.length===3;
    setEntrega(entregando.current?{ids:novas,visiveis:1}:null);
    atual.current=novo;setEstado(novo);gravado.current=salvarConversa(novo);setSalvo(gravado.current);
  },[]);
  const receber=useCallback((externo:EstadoConversa|null)=>{
    if(!atual.current)return;
    const contexto=externo?.data===dataLocalIso()?externo.contexto:atual.current.contexto;
    if(contexto.data!==dataLocalIso())return;
    const novo=prepararConversa(usuario.id,contexto,externo);
    if(externo&&novo!==externo){aplicar(novo);return;}
    const anteriores=new Set(atual.current.mensagens.map(m=>m.id));
    setAnimadas(novo.mensagens.filter(m=>!anteriores.has(m.id)).slice(-3).map(m=>m.id));
    entregando.current=false;setEntrega(null);
    atual.current=novo;setEstado(novo);gravado.current=!!externo;setSalvo(!!externo);
  },[usuario.id,aplicar]);
  useEffect(()=>{
    const atualizar=(event:StorageEvent)=>{
      if(event.key===null||event.key===`caipo:conversa:v1:${usuario.id.toLowerCase()}`)receber(lerConversa(usuario.id));
    };
    window.addEventListener('storage',atualizar);return()=>window.removeEventListener('storage',atualizar);
  },[usuario.id,receber]);
  const carregar=useCallback(async(signal?:AbortSignal)=>{
    const pedido=++geracao.current;
    const cancelado=()=>!!signal?.aborted||pedido!==geracao.current;
    setCarregando(true);setErro('');setConfirmandoLimpeza(false);
    const salvo=atual.current??lerConversa(usuario.id);
    try{
      const hoje=dataLocalIso();
      const response=await fetch(`/api/cronograma/dia?data=${hoje}`,{cache:'no-store',signal});
      if(!response.ok)throw new Error('Cronograma indisponível.');
      const value:unknown=await response.json();
      const contexto=contextoDoCronograma(value,usuario.nome);
      if(contexto.data!==hoje)throw new Error('Data desatualizada.');
      if(!cancelado()){
        const recente=gravado.current?lerConversa(usuario.id)??atual.current??salvo:atual.current??salvo;
        aplicar(prepararConversa(usuario.id,contexto,recente));
      }
    }catch{
      if(cancelado())return;
      if(salvo?.data===dataLocalIso()){
        aplicar(prepararConversa(usuario.id,salvo.contexto,salvo));
        setErro(`Não consegui atualizar o cronograma. Continuamos com o contexto de ${new Date(`${salvo.data}T12:00:00`).toLocaleDateString('pt-BR')}; tente novamente para considerar as mudanças de hoje.`);
      }else{
        atual.current=null;setEstado(null);
        setErro('Não consegui consultar seu cronograma de hoje. Tente novamente para começar uma nova conversa.');
      }
    }finally{if(!cancelado())setCarregando(false);}
  },[aplicar,usuario.id,usuario.nome]);
  useEffect(()=>{
    if(aberto&&!dialog.current?.open)dialog.current?.showModal();
    if(!aberto&&dialog.current?.open)dialog.current.close();
    if(!aberto||!diaAtual)return;
    const controller=new AbortController();
    void Promise.resolve().then(()=>{if(!controller.signal.aborted)void carregar(controller.signal);});
    return()=>{controller.abort();cancelarPedidos();};
  },[aberto,carregar,cancelarPedidos,diaAtual]);
  useEffect(()=>{
    if(!aberto||carregando||!entrega||entrega.visiveis>=entrega.ids.length)return;
    const timer=window.setTimeout(()=>{
      if(entrega.visiveis+1===entrega.ids.length)entregando.current=false;
      setEntrega(anterior=>anterior===entrega?{...anterior,visiveis:anterior.visiveis+1}:anterior);
    },entrega.visiveis===1?700:2400);
    return()=>window.clearTimeout(timer);
  },[aberto,carregando,entrega]);
  const emSequencia=!!entrega&&entrega.visiveis<entrega.ids.length;
  useEffect(()=>{
    if(!aberto||!estado||carregando)return;
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
  },[aberto,estado,carregando,entrega,emSequencia]);
  useEffect(()=>{
    if(!aberto||!estado||carregando||emSequencia||!focarOpcoes.current)return;
    const destino=opcoesRecolhidas?controleOpcoes.current:opcoes.current?.querySelector('button');
    destino?.focus({preventScroll:true});
    focarOpcoes.current=false;
  },[aberto,carregando,emSequencia,estado,opcoesRecolhidas]);
  const responder=async(perguntaId:string,opcaoId:string,tempoClique:number)=>{
    const atualEstado=atual.current;
    if(atualEstado&&atualEstado.data!==dataLocalIso()){void carregar();return;}
    if(!atualEstado||respondendo.current||entregando.current||atualEstado.perguntaId!==perguntaId||carregando||ultimaResposta.current!==null&&tempoClique-ultimaResposta.current<250)return;
    respondendo.current=true;
    const pedido=geracao.current;
    try{
      const responderAtual=()=>{
        if(pedido!==geracao.current)return;
        const externo=lerConversa(usuario.id),base=atual.current;
        if(gravado.current&&externo&&externo.mensagens.at(-1)?.id!==base?.mensagens.at(-1)?.id){receber(externo);return;}
        if(!base||base.perguntaId!==perguntaId||base.mensagens.at(-1)?.id!==atualEstado.mensagens.at(-1)?.id)return;
        const novo=responderEstado(base,opcaoId);
        ultimaResposta.current=tempoClique;focarOpcoes.current=true;aplicar(novo,true);
      };
      if(navigator.locks)await navigator.locks.request(`caipo-conversa:${usuario.id}`,responderAtual);else responderAtual();
    }catch{setErro('Essa opção foi atualizada. Reabra a conversa para continuar.');}
    finally{respondendo.current=false;}
  };
  const reiniciar=()=>{
    if(!atual.current)return;
    const removeu=limparConversa(usuario.id);
    const novo=prepararConversa(usuario.id,atual.current.contexto,null);
    aplicar(novo);if(!removeu)setSalvo(false);setConfirmandoLimpeza(false);
  };
  const pergunta=estado?obterPergunta(estado.perguntaId,estado.contexto):null;
  const ocultas=new Set(entrega?.ids.slice(entrega.visiveis));
  const mensagensVisiveis=estado?.mensagens.filter(m=>!ocultas.has(m.id))??[];
  const temHistorico=mensagensVisiveis.length>1;
  return <dialog ref={dialog} className={styles.dialog} data-opcoes-recolhidas={opcoesRecolhidas} aria-labelledby="conversa-caipo-titulo" onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{
    if(event.target!==event.currentTarget)return;
    const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect();
    if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)onClose();
  }}>
    <div className={styles.handle} aria-hidden="true" />
    <header className={styles.header}>
      <span className={styles.avatar} aria-hidden="true">{aberto&&<Image src="/frequencia/caipo-repouso.png" width={47} height={54} alt="" loading="eager" unoptimized />}</span>
      <h2 id="conversa-caipo-titulo">Conversa com o Caipo</h2>
      <button type="button" aria-label="Fechar conversa" onClick={onClose}>
        <picture className={styles.closeIcon}>
          <source media="(width < 1024px)" srcSet={`/configuracoes/fechar-compacto${sufixoIcone}.svg`} />
          <Image src={`/frequencia/fechar-conversa${sufixoIcone}.svg`} width={21} height={21} alt="" loading="eager" unoptimized />
        </picture>
      </button>
    </header>
    {carregando?<SkeletonConteudo label="Preparando a conversa" className={styles.loading}>
      <BlocoSkeleton largura="80%" altura="54px" />
      <BlocoSkeleton largura="58%" altura="35px" />
      <BlocoSkeleton largura="85%" altura="54px" />
    </SkeletonConteudo>:<>
      {erro&&<div className={styles.notice} role="status">{erro} <button type="button" onClick={()=>void carregar()}>Tentar novamente</button></div>}
      <div ref={log} className={styles.log} role="log" aria-label="Histórico da conversa" aria-live="polite" aria-relevant="additions">
        {mensagensVisiveis.map((mensagem,index)=>{
          const dia=mensagem.criadoEm?dataLocalIso(new Date(mensagem.criadoEm)):estado!.data;
          const anterior=mensagensVisiveis[index-1];
          const diaAnterior=anterior?.criadoEm?dataLocalIso(new Date(anterior.criadoEm)):estado!.data;
          const ordem=animadas.indexOf(mensagem.id);
          return <Fragment key={mensagem.id}>
            {temHistorico&&index>0&&dia!==diaAnterior&&<div className={styles.date}><time dateTime={dia}>{formatarDia(dia)}</time></div>}
            <div className={`${styles.message} ${mensagem.autor==='usuario'?styles.user:styles.caipo} ${ordem>=0?styles.enter:''}`}>
              <span className={styles.author}>{mensagem.autor==='caipo'?'Caipo':'Você'}</span><p>{mensagem.texto}</p>
              {temHistorico&&mensagem.criadoEm&&<time className={styles.time} dateTime={mensagem.criadoEm}>{new Date(mensagem.criadoEm).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time>}
            </div>
          </Fragment>;
        })}
        {emSequencia&&<div className={styles.typing} role="status"><span className={styles.typingDots} aria-hidden="true"><span className={styles.typingDot}/><span className={styles.typingDot}/><span className={styles.typingDot}/></span>Caipo está digitando...</div>}
      </div>
      {pergunta&&!emSequencia&&<section className={styles.choicesPanel} aria-labelledby="conversa-opcoes">
        <div className={styles.choicesHeader}>
          <h3 id="conversa-opcoes">Escolha uma resposta</h3>
          <button ref={controleOpcoes} className={styles.choicesToggle} type="button" aria-expanded={!opcoesRecolhidas} aria-controls="conversa-respostas" onClick={()=>setOpcoesRecolhidas(valor=>!valor)}>
            {opcoesRecolhidas?'Mostrar respostas':'Recolher respostas'}<span aria-hidden="true" />
          </button>
        </div>
        <div key={estado?.mensagens.at(-1)?.id} id="conversa-respostas" ref={opcoes} className={styles.choices} role="group" aria-labelledby="conversa-opcoes" hidden={opcoesRecolhidas}>
          {pergunta.opcoes.map(opcao=><button key={`${pergunta.id}:${opcao.id}`} type="button" onClick={event=>responder(pergunta.id,opcao.id,event.timeStamp)}>{opcao.texto}</button>)}
        </div>
      </section>}
      {((!salvo&&estado)||temHistorico)&&<footer className={styles.footer}>
        {!salvo&&estado&&<p role="status">Não foi possível salvar neste navegador. O histórico pode ser perdido ao sair.</p>}
        {temHistorico&&(confirmandoLimpeza?<div className={styles.clear}><p>Apagar a conversa de hoje e começar novamente?</p><button type="button" onClick={reiniciar}>Apagar e recomeçar</button><button type="button" onClick={()=>setConfirmandoLimpeza(false)}>Manter conversa</button></div>:<button className={styles.clearButton} type="button" onClick={()=>setConfirmandoLimpeza(true)}>Nova conversa</button>)}
      </footer>}
    </>}
  </dialog>;
}
