'use client';

import { useEffect, useRef, useState } from 'react';
import type { Flashcard, FlashcardInput } from '@/types/flashcard';
import { FLASHCARD_LIMITS, FLASHCARDS_PER_ACCOUNT, FLASHCARDS_PER_BATCH, MATERIAS_FLASHCARDS, validarFlashcardInput } from '@/lib/flashcards-validation';
import styles from './FlashcardEditor.module.css';

interface Props {
  card: Flashcard | null;
  materias: string[];
  onSave: (input: FlashcardInput) => Promise<void>;
  onSaveMany: (inputs: FlashcardInput[]) => Promise<void>;
  vagasDisponiveis: number;
  aguardeSegundos?: number;
  onClose: () => void;
}

interface Rascunho { id: number; pergunta: string; resposta: string }
const OUTRA_MATERIA = 'nova-materia';

export default function FlashcardEditor({ card, materias, onSave, onSaveMany, vagasDisponiveis, aguardeSegundos = 0, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const enviandoRef = useRef(false);
  const proximoId = useRef(2);
  const [rascunhos, setRascunhos] = useState<Rascunho[]>(() => [{ id: 1, pergunta: card?.pergunta ?? '', resposta: card?.resposta ?? '' }]);
  const [materiaSelecionada, setMateriaSelecionada] = useState(card?.materia ? `materia:${card.materia}` : '');
  const [outraMateria, setOutraMateria] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const vagas = Number.isFinite(vagasDisponiveis) ? Math.max(0, Math.floor(vagasDisponiveis)) : 0;
  const maximo = card ? 1 : Math.min(FLASHCARDS_PER_BATCH, vagas);
  const limiteAtingido = !card && rascunhos.length >= maximo;
  const opcoesMateria = [...new Set([...MATERIAS_FLASHCARDS, ...materias, card?.materia ?? ''].map(item => item.trim()).filter(Boolean))];

  useEffect(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }, []);

  const fechar = () => {
    if (!enviandoRef.current) onClose();
  };

  const informarErro = (mensagem: string, inputId?: string) => {
    setErro(mensagem);
    if (inputId) document.getElementById(inputId)?.focus();
  };

  const adicionar = () => {
    if (enviandoRef.current || limiteAtingido || card) return;
    const id = proximoId.current++;
    setRascunhos(atual => [...atual, { id, pergunta: '', resposta: '' }]);
    setErro('');
    window.requestAnimationFrame(() => document.getElementById(`flashcard-pergunta-${id}`)?.focus());
  };

  const alterar = (id: number, campo: 'pergunta' | 'resposta', valor: string) => {
    setRascunhos(atual => atual.map(item => item.id === id ? { ...item, [campo]: valor } : item));
    setErro('');
  };

  const salvar = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enviandoRef.current) return;
    if (!card && aguardeSegundos > 0) { informarErro(`Aguarde ${aguardeSegundos} segundos antes de criar novos flashcards.`); return; }
    if (!card && (maximo === 0 || rascunhos.length > maximo)) {
      informarErro(vagas === 0 ? `Você atingiu o limite de ${FLASHCARDS_PER_ACCOUNT} flashcards. Exclua um cartão para adicionar novos.` : `Você pode adicionar no máximo ${maximo} cartões neste envio.`);
      return;
    }
    if (materiaSelecionada === OUTRA_MATERIA && !outraMateria.trim()) {
      informarErro('Informe o nome da outra matéria ou selecione uma das opções.', 'flashcard-outra-materia');
      return;
    }
    const materia = materiaSelecionada === OUTRA_MATERIA ? outraMateria : materiaSelecionada.slice('materia:'.length);
    const inputs: FlashcardInput[] = [];
    for (let indice = 0; indice < rascunhos.length; indice++) {
      const rascunho = rascunhos[indice];
      try {
        inputs.push(validarFlashcardInput({ pergunta: rascunho.pergunta, resposta: rascunho.resposta, materia }));
      } catch (error) {
        const mensagem = error instanceof Error ? error.message : 'Preencha a pergunta e a resposta.';
        const campo = mensagem.includes('matéria') ? (materiaSelecionada === OUTRA_MATERIA ? 'flashcard-outra-materia' : 'flashcard-materia')
          : `flashcard-${mensagem.includes('resposta') ? 'resposta' : 'pergunta'}-${rascunho.id}`;
        informarErro(`${card ? '' : `Cartão ${indice + 1}: `}${mensagem}`, campo);
        return;
      }
    }
    enviandoRef.current = true;
    setSalvando(true);
    setErro('');
    try {
      if (card) await onSave(inputs[0]);
      else await onSaveMany(inputs);
      onClose();
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível salvar os cartões. Tente novamente.');
    } finally {
      enviandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <dialog ref={dialogRef} className={styles.dialog} data-batch={rascunhos.length > 1} data-editing={Boolean(card)} aria-labelledby="flashcard-editor-titulo" aria-describedby="flashcard-editor-intro" onCancel={event => {
      event.preventDefault();
      fechar();
    }}>
      <form method="post" onSubmit={salvar} aria-busy={salvando} noValidate>
        <div className={styles.heading}>
          <h2 id="flashcard-editor-titulo">{card ? 'Editar flashcard' : rascunhos.length > 1 ? 'Novos flashcards' : 'Novo flashcard'}</h2>
          <button type="button" className={styles.close} aria-label="Fechar formulário" disabled={salvando} onClick={fechar}>×</button>
        </div>
        <p id="flashcard-editor-intro" className={styles.intro}>Associe a pergunta a uma matéria e escreva a resposta.</p>
        <fieldset disabled={salvando} className={styles.fields}>
          <div className={styles.subject}>
            <label htmlFor="flashcard-materia">Matéria</label>
            <select id="flashcard-materia" value={materiaSelecionada} onChange={event => { setMateriaSelecionada(event.target.value); setErro(''); }}>
              <option value="">{card ? 'Geral / sem matéria' : 'Escolha uma matéria'}</option>
              {opcoesMateria.map(item => <option key={item} value={`materia:${item}`}>{item}</option>)}
              <option value={OUTRA_MATERIA}>Outra matéria</option>
            </select>
            {materiaSelecionada === OUTRA_MATERIA && (
              <div className={styles.customSubject}>
                <label htmlFor="flashcard-outra-materia">Nome da outra matéria</label>
                <input id="flashcard-outra-materia" type="text" value={outraMateria} onChange={event => { setOutraMateria(event.target.value); setErro(''); }} maxLength={FLASHCARD_LIMITS.materia} placeholder="Digite o nome da matéria" />
              </div>
            )}
          </div>
          <div className={styles.drafts}>
            {rascunhos.map((rascunho, indice) => (
              <section key={rascunho.id} className={styles.draft} aria-labelledby={`flashcard-rascunho-${rascunho.id}`}>
                <div className={styles.draftHeading}>
                  <h3 id={`flashcard-rascunho-${rascunho.id}`}>{rascunhos.length === 1 ? 'Cartão' : `Cartão ${indice + 1}`}</h3>
                  {!card && rascunhos.length > 1 && <button type="button" className={styles.remove} aria-label={`Remover cartão ${indice + 1}`} onClick={() => { setRascunhos(atual => atual.filter(item => item.id !== rascunho.id)); setErro(''); }}>Remover</button>}
                </div>
                <div>
                  <label htmlFor={`flashcard-pergunta-${rascunho.id}`}>Frente</label>
                  <textarea id={`flashcard-pergunta-${rascunho.id}`} aria-label={`Pergunta do cartão ${indice + 1}`} value={rascunho.pergunta} onChange={event => alterar(rascunho.id, 'pergunta', event.target.value)} required maxLength={FLASHCARD_LIMITS.pergunta} rows={1} placeholder="Escreva a pergunta" />
                </div>
                <div>
                  <label htmlFor={`flashcard-resposta-${rascunho.id}`}>Verso</label>
                  <textarea id={`flashcard-resposta-${rascunho.id}`} aria-label={`Resposta do cartão ${indice + 1}`} value={rascunho.resposta} onChange={event => alterar(rascunho.id, 'resposta', event.target.value)} required maxLength={FLASHCARD_LIMITS.resposta} rows={card ? 2 : 1} placeholder="Escreva a resposta" />
                </div>
              </section>
            ))}
          </div>
        </fieldset>
        {!card && limiteAtingido && <p className={styles.waitNotice}>{vagas === 0 ? `Você atingiu o limite de ${FLASHCARDS_PER_ACCOUNT} flashcards.` : `Você pode adicionar até ${maximo} cartões neste envio.`}</p>}
        {erro && <p id="flashcard-editor-erro" className={styles.error} role="alert">{erro}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={salvando} onClick={fechar}>Cancelar</button>
          {!card && <button type="button" className={styles.add} disabled={salvando || limiteAtingido} onClick={adicionar}><span aria-hidden="true">＋</span> Adicionar outro cartão</button>}
          <button type="submit" className={styles.primary} disabled={salvando || (!card && (maximo === 0 || rascunhos.length > maximo || aguardeSegundos > 0))}>{salvando ? 'Salvando...' : card ? 'Salvar alterações' : aguardeSegundos > 0 ? `Aguarde ${aguardeSegundos}s` : rascunhos.length === 1 ? 'Salvar flashcard' : `Salvar ${rascunhos.length} flashcards`}</button>
        </div>
      </form>
    </dialog>
  );
}
