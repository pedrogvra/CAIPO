'use client';

import { useEffect, useId, useReducer, useRef, useState } from 'react';
import Image from 'next/image';
import type { Flashcard } from '@/types/flashcard';
import { embaralharCartoes, iniciarEstudo, reduzirEstudo, resultadoEstudo } from '@/lib/flashcard-study';
import CartaoRevisao from './CartaoRevisao';
import styles from './flashcards-study.module.css';

interface Props {
  cards: Flashcard[];
  embaralhar: boolean;
  onClose: () => void;
}

export default function FlashcardStudy({ cards, embaralhar, onClose }: Props) {
  const [state, dispatch] = useReducer(reduzirEstudo, cards, cartoes => iniciarEstudo(cartoes, embaralhar));
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const controlRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const exitRef = useRef<HTMLDialogElement>(null);
  const textoId = useId();
  const cartao = state.cartoes[state.indice];
  const resultado = resultadoEstudo(state);
  const emAndamento = !resultado.concluido && (state.indice > 0 || state.revelado);

  useEffect(() => {
    if (cartao) controlRef.current?.focus({ preventScroll: true });
    else resultRef.current?.focus({ preventScroll: true });
  }, [state.indice, state.revelado, cartao]);

  useEffect(() => {
    if (!emAndamento) return;
    const avisarAntesDeSair = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', avisarAntesDeSair);
    return () => window.removeEventListener('beforeunload', avisarAntesDeSair);
  }, [emAndamento]);

  useEffect(() => {
    const dialog = exitRef.current;
    if (confirmandoSaida && !dialog?.open) dialog?.showModal();
    if (!confirmandoSaida && dialog?.open) dialog.close();
  }, [confirmandoSaida]);

  useEffect(() => {
    const aoPressionar = (event: KeyboardEvent) => {
      if (!cartao || event.repeat || event.ctrlKey || event.metaKey || event.altKey || exitRef.current?.open) return;
      if (!rootRef.current?.contains(document.activeElement)) return;
      const acertou = event.key === '2' || event.key === 'ArrowRight';
      const errou = event.key === '1' || event.key === 'ArrowLeft';
      if (!state.revelado || (!acertou && !errou)) return;
      event.preventDefault();
      dispatch({ tipo: 'avaliar', id: cartao.id, indice: state.indice, acertou });
    };
    document.addEventListener('keydown', aoPressionar);
    return () => document.removeEventListener('keydown', aoPressionar);
  }, [cartao, state.indice, state.revelado]);

  const rever = () => {
    dispatch({ tipo: 'reiniciar', cartoes: embaralhar ? embaralharCartoes(resultado.errados) : resultado.errados });
  };

  const pedirSaida = () => {
    if (!emAndamento) onClose();
    else setConfirmandoSaida(true);
  };

  return (
    <section ref={rootRef} className={styles.study} aria-label="Revisão de flashcards">
      {cartao ? (
        <>
          <h1>Revisar flashcards</h1>
          <button type="button" className={styles.back} onClick={pedirSaida}>← &nbsp;Voltar para biblioteca</button>
          <div className={styles.progressInfo}>
            <p aria-live="polite" aria-atomic="true">Cartão {state.indice + 1} de {resultado.total}</p>
            <progress className={styles.progress} value={resultado.respondidos + Number(state.revelado)} max={resultado.total} aria-label="Progresso da revisão" />
          </div>
          <article className={styles.exercise}>
            <span className={styles.subject}>{cartao.materia || 'Geral'}</span>
            <CartaoRevisao
              key={`${state.indice}-${cartao.id}`}
              pergunta={cartao.pergunta} resposta={cartao.resposta} virado={state.revelado}
              botaoRef={state.revelado ? undefined : controlRef}
              respostaId={`${textoId}-resposta`}
              onVirar={() => dispatch({ tipo: 'virar', id: cartao.id, indice: state.indice })}
              onAvaliar={acertou => dispatch({ tipo: 'avaliar', id: cartao.id, indice: state.indice, acertou })}
            />
            {state.revelado && (
              <div className={styles.grading}>
                <p>Arraste para a esquerda se errou ou para a direita se acertou.</p>
                <div>
                  <button type="button" className={styles.secondary} aria-keyshortcuts="1 ArrowLeft" onClick={() => dispatch({ tipo: 'avaliar', id: cartao.id, indice: state.indice, acertou: false })}><span aria-hidden="true">← </span>Errei</button>
                  <button ref={controlRef} type="button" className={styles.primary} aria-keyshortcuts="2 ArrowRight" aria-describedby={`${textoId}-resposta`} onClick={() => dispatch({ tipo: 'avaliar', id: cartao.id, indice: state.indice, acertou: true })}>Acertei<span aria-hidden="true"> →</span></button>
                </div>
              </div>
            )}
          </article>
        </>
      ) : (
        <div className={styles.results}>
          <div className={styles.resultHeader}>
            <div><h1 ref={resultRef} tabIndex={-1}>Revisão concluída</h1><p>Veja o que lembra e o que vale retomar.</p></div>
            <button type="button" className={styles.resultBack} onClick={onClose}>Voltar à biblioteca</button>
          </div>
          <div className={styles.resultPanel}>
            {resultado.erros === 0
              ? <Image className={styles.resultMascot} src="/auth/caipo-blink.svg" alt="" width={211.378} height={240.291} />
              : <Image className={styles.resultMascot} src="/design-caipo/welcome-caipo.svg" alt="" width={65.8514} height={74.859} />}
            <h2>{resultado.total} {resultado.total === 1 ? 'cartão revisado' : 'cartões revisados'}</h2>
            <ul className={styles.evaluations}>
              {state.avaliacoes.map(({ cartao: item, acertou }) => (
                <li key={item.id} data-acertou={acertou}>
                  <strong>{acertou ? 'Resposta lembrada' : 'Cartão para revisar'}</strong>
                  <p>{item.pergunta}</p>
                </li>
              ))}
            </ul>
            <button type="button" className={styles.primary} onClick={resultado.erros ? rever : onClose}>
              {resultado.erros === 1 ? 'Rever cartão' : resultado.erros ? 'Rever cartões' : 'Voltar à biblioteca'}
            </button>
          </div>
          <button type="button" className={`${styles.back} ${styles.compactResultBack}`} onClick={onClose}>Voltar à biblioteca</button>
        </div>
      )}

      <dialog
        ref={exitRef}
        className={styles.exitDialog}
        aria-labelledby={`${textoId}-sair`}
        aria-describedby={`${textoId}-sair-aviso`}
        onCancel={event => { event.preventDefault(); setConfirmandoSaida(false); }}
      >
        <h2 id={`${textoId}-sair`}>Encerrar esta revisão?</h2>
        <p id={`${textoId}-sair-aviso`}>Você respondeu {resultado.respondidos} de {resultado.total} cartões. Seus flashcards continuam salvos.</p>
        <div>
          <button type="button" className={styles.secondary} onClick={() => setConfirmandoSaida(false)}>Continuar revisão</button>
          <button type="button" className={styles.primary} onClick={onClose}>Encerrar revisão</button>
        </div>
      </dialog>
    </section>
  );
}
