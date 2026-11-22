'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import FlashcardEditor from '@/components/flashcards/FlashcardEditor';
import FlashcardStudy from '@/components/flashcards/FlashcardStudy';
import { FLASHCARDS_PER_ACCOUNT, FLASHCARDS_PER_BATCH, FLASHCARDS_COOLDOWN_SECONDS, MATERIAS_FLASHCARDS, isFlashcard } from '@/lib/flashcards-validation';
import type { Flashcard, FlashcardInput } from '@/types/flashcard';
import styles from '@/components/flashcards/Flashcards.module.css';
import { SkeletonLista, SkeletonPagina } from '@/components/layout/Carregamento';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import { FLASHCARDS_TUTORIAL } from '@/lib/tutorial-exemplos';

const normalizar = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

function FlashcardMenu({ id, title, variant, style, onClose, children }: { id: string; title: string; variant: 'filter' | 'options'; style?: CSSProperties; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} className={styles.dialog} data-menu={variant} style={style} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
      <div className={styles.dialogHeading}>
        <h2 id={id}>{title}</h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">×</button>
      </div>
      {children}
    </dialog>
  );
}

function ConfirmarExclusao({ card, onDelete, onClose }: { card: Flashcard; onDelete: () => Promise<void>; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const enviandoRef = useRef(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { if (!dialogRef.current?.open) dialogRef.current?.showModal(); }, []);
  const excluir = async () => {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setExcluindo(true);
    setErro('');
    try { await onDelete(); onClose(); }
    catch (error) { setErro(error instanceof Error ? error.message : 'Não foi possível excluir o cartão.'); }
    finally { enviandoRef.current = false; setExcluindo(false); }
  };
  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="flashcard-excluir-titulo" aria-describedby="flashcard-excluir-aviso" onCancel={event => { event.preventDefault(); if (!enviandoRef.current) onClose(); }}>
      <div className={styles.dialogHeading}>
        <h2 id="flashcard-excluir-titulo">Excluir flashcard?</h2>
        <button type="button" className={styles.close} aria-label="Fechar" disabled={excluindo} onClick={onClose}>×</button>
      </div>
      <p id="flashcard-excluir-aviso" className={styles.dialogIntro}>O cartão será removido da sua biblioteca.</p>
      <p className={styles.deletePreview}>{card.pergunta}</p>
      {erro && <p role="alert" className={styles.formError}>{erro}</p>}
      <div className={styles.dialogActions}>
        <button type="button" className={styles.secondary} disabled={excluindo} onClick={onClose}>Cancelar</button>
        <button type="button" className={styles.danger} disabled={excluindo} onClick={() => void excluir()}>{excluindo ? 'Excluindo...' : 'Excluir flashcard'}</button>
      </div>
    </dialog>
  );
}

export default function FlashcardsPage() {
  const router = useRouter();
  const { usuario, loading } = useAuth();
  const { notificarSucesso } = useNotificacao();
  const demonstracao = Boolean(useTutorialCaipo()?.demonstracao);
  const [cardsReais, setCards] = useState<Flashcard[]>([]);
  const [carregandoReal, setCarregando] = useState(true);
  const [erroReal, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroMateria, setFiltroMateria] = useState('all');
  const [filtroAberto, setFiltroAberto] = useState(false);
  const [opcoesCard, setOpcoesCard] = useState<{ card: Flashcard; style: CSSProperties } | null>(null);
  const [editor, setEditor] = useState<{ card: Flashcard | null } | null>(null);
  const [excluirCard, setExcluirCard] = useState<Flashcard | null>(null);
  const [sessao, setSessao] = useState<Flashcard[] | null>(null);
  const [liberadoEm, setLiberadoEm] = useState(0);
  const [agora, setAgora] = useState(0);
  const cards = demonstracao ? FLASHCARDS_TUTORIAL : cardsReais;
  const carregando = !demonstracao && carregandoReal;
  const erro = demonstracao ? '' : erroReal;
  const aguardeSegundos = demonstracao ? 0 : Math.max(0, Math.ceil((liberadoEm - agora) / 1000));
  const usuarioId = usuario?.id;

  const iniciarEspera = (segundos: unknown) => {
    const espera = typeof segundos === 'number' && Number.isFinite(segundos) ? Math.min(FLASHCARDS_COOLDOWN_SECONDS, Math.max(0, segundos)) : 0;
    const instante = Date.now();
    setAgora(instante);
    setLiberadoEm(instante + espera * 1000);
  };

  useEffect(() => {
    if (!liberadoEm) return;
    const atualizar = () => { const instante = Date.now(); setAgora(instante); if (instante >= liberadoEm) setLiberadoEm(0); };
    const timer = window.setInterval(atualizar, 1000);
    window.addEventListener('focus', atualizar);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', atualizar); };
  }, [liberadoEm]);

  const carregar = useCallback(async (signal?: AbortSignal) => {
    setCarregando(true);
    setErro('');
    try {
      const response = await fetch('/api/flashcards', { signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível carregar seus flashcards.');
      const data: unknown = await response.json();
      if (typeof data !== 'object' || data === null || !('flashcards' in data) || !Array.isArray(data.flashcards) || !data.flashcards.every(isFlashcard)) throw new Error('Resposta inválida.');
      if (!signal?.aborted) {
        setCards(data.flashcards.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id)));
        iniciarEspera('aguardeSegundos' in data ? data.aguardeSegundos : 0);
      }
    } catch {
      if (!signal?.aborted) setErro('Não foi possível carregar seus flashcards. Tente novamente.');
    } finally { if (!signal?.aborted) setCarregando(false); }
  }, []);

  useEffect(() => {
    if (!loading && !usuarioId) router.replace('/login');
  }, [loading, usuarioId, router]);

  useEffect(() => {
    if (!usuarioId || demonstracao) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => { if (!controller.signal.aborted) return carregar(controller.signal); });
    return () => controller.abort();
  }, [usuarioId, carregar, demonstracao]);

  const materias = useMemo(() => [...new Set([...MATERIAS_FLASHCARDS, ...cards.map(card => card.materia).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [cards]);
  const opcoesFiltro = [
    { valor: 'all', titulo: 'Todas as matérias' },
    ...[...new Set(cards.map(card => card.materia))].map(materia => ({ valor: `materia:${materia}`, titulo: materia || 'Geral' })),
  ];
  const filtroAtual = opcoesFiltro.some(opcao => opcao.valor === filtroMateria) ? filtroMateria : 'all';
  const vagasDisponiveis = Math.max(0, FLASHCARDS_PER_ACCOUNT - cards.length);
  const filtrados = cards.filter(card => (filtroAtual === 'all' || filtroAtual === `materia:${card.materia}`)
    && normalizar(`${card.pergunta}\n${card.resposta}\n${card.materia}`).includes(normalizar(busca.trim())));

  const salvar = async (input: FlashcardInput) => {
    const id = editor?.card?.id;
    const response = await fetch('/api/flashcards', {
      method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, ...(id ? { id } : {}) }),
    });
    const data = await response.json().catch(() => null) as { flashcard?: unknown; error?: unknown } | null;
    if (!response.ok || !isFlashcard(data?.flashcard) || (id && data.flashcard.id !== id)) {
      throw new Error(typeof data?.error === 'string' ? data.error : 'Não foi possível salvar o cartão. Tente novamente.');
    }
    const salvo = data.flashcard;
    setCards(atual => id ? atual.map(card => card.id === id ? salvo : card) : [salvo, ...atual]);
    notificarSucesso(id ? 'Flashcard atualizado com sucesso!' : 'Flashcard criado com sucesso!');
  };

  const excluir = async () => {
    if (!excluirCard) return;
    const response = await fetch('/api/flashcards', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: excluirCard.id }) });
    const data = await response.json().catch(() => null) as { success?: boolean; id?: string; error?: unknown } | null;
    if (!response.ok || data?.success !== true || data.id !== excluirCard.id) throw new Error(typeof data?.error === 'string' ? data.error : 'Não foi possível excluir o cartão. Tente novamente.');
    setCards(atual => atual.filter(card => card.id !== excluirCard.id));
    notificarSucesso('Flashcard excluído com sucesso!');
  };

  const salvarMuitos = async (inputs: FlashcardInput[]) => {
    if (aguardeSegundos > 0) throw new Error(`Aguarde ${aguardeSegundos} segundos antes de criar novos flashcards.`);
    if (!inputs.length || inputs.length > Math.min(FLASHCARDS_PER_BATCH, vagasDisponiveis)) {
      throw new Error(`Você pode adicionar até ${Math.min(FLASHCARDS_PER_BATCH, vagasDisponiveis)} cartões neste envio.`);
    }
    const response = await fetch('/api/flashcards', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flashcards: inputs }),
    });
    const data = await response.json().catch(() => null) as { flashcards?: unknown; error?: unknown; aguardeSegundos?: unknown } | null;
    if (response.status === 429) iniciarEspera(data?.aguardeSegundos ?? FLASHCARDS_COOLDOWN_SECONDS);
    if (!response.ok || !Array.isArray(data?.flashcards) || data.flashcards.length !== inputs.length
      || !data.flashcards.every(isFlashcard) || new Set(data.flashcards.map(card => card.id)).size !== inputs.length) {
      throw new Error(typeof data?.error === 'string' ? data.error : 'Não foi possível salvar os cartões. Tente novamente.');
    }
    const salvos: Flashcard[] = data.flashcards;
    setCards(atual => [...salvos, ...atual]);
    iniciarEspera(data?.aguardeSegundos ?? FLASHCARDS_COOLDOWN_SECONDS);
    notificarSucesso(salvos.length === 1 ? 'Flashcard criado com sucesso!' : `${salvos.length} flashcards criados com sucesso!`);
  };

  if (loading || !usuario) return <SkeletonPagina pagina="flashcards" />;

  const podeCriar = !carregando && !erro && vagasDisponiveis > 0 && aguardeSegundos === 0;
  const abrirCadastro = () => setEditor({ card: null });
  const materiaAtual = filtroAtual !== 'all' ? opcoesFiltro.find(opcao => opcao.valor === filtroAtual)?.titulo : null;
  const estudar = () => setSessao(filtrados.slice());
  const textoEstudar = filtrados.length === 1 ? 'Estudar cartão' : 'Estudar cartões';
  const contagem = `${materiaAtual || busca.trim() ? `${filtrados.length} de ${cards.length}` : `${cards.length} de ${FLASHCARDS_PER_ACCOUNT}`} cartões`;

  const abrirOpcoes = (card: Flashcard, button: HTMLButtonElement) => {
    const bounds = button.getBoundingClientRect();
    const top = innerHeight - bounds.bottom > 104 ? bounds.bottom + 6 : Math.max(8, bounds.top - 98);
    setOpcoesCard({ card, style: { '--menu-top': `${top}px`, '--menu-right': `${innerWidth - bounds.right}px` } as CSSProperties });
  };

  return (
    <div className={`${styles.page} flashcards-page`} inert={demonstracao}>
      {sessao && !demonstracao ? <FlashcardStudy cards={sessao} embaralhar onClose={() => setSessao(null)} /> : (
        <section data-tutorial="flashcards-painel" data-filtered={Boolean(materiaAtual)} className={`${styles.panel} caipo-content-in`} aria-labelledby="flashcards-titulo">
          <div data-tutorial="flashcards-cabecalho" className={styles.heading}>
            <div><h1 id="flashcards-titulo">Flashcards</h1><p>{materiaAtual ? `Biblioteca filtrada por ${materiaAtual}.` : 'Organize perguntas e revise por matéria.'}</p></div>
            <div className={styles.headingActions}>
              <button data-tutorial={cards.length ? 'flashcards-criar' : undefined} type="button" className={`${styles.primary} ${cards.length === 0 ? styles.newEmpty : ''}`} disabled={!podeCriar} onClick={abrirCadastro}>{aguardeSegundos > 0 ? `Aguarde ${aguardeSegundos}s` : 'Novo flashcard'}</button>
              {materiaAtual && <button type="button" className={`${styles.primary} ${styles.filteredStudy}`} disabled={!filtrados.length} onClick={estudar}>{textoEstudar}</button>}
            </div>
          </div>
          <div data-tutorial="flashcards-biblioteca" className={styles.library}>
          {!carregando && !erro && aguardeSegundos > 0 && <p className={styles.creationHint}>Novos cartões em {aguardeSegundos}s. Você pode estudar e editar enquanto espera.</p>}
          {!carregando && !erro && vagasDisponiveis === 0 && <p className={styles.quotaNotice} role="status">Você atingiu o limite de {FLASHCARDS_PER_ACCOUNT} flashcards. Exclua um cartão para adicionar novos. Você pode continuar editando e estudando.</p>}
          {carregando ? <SkeletonLista label="Carregando seus flashcards" /> : erro ? (
            <div className={styles.empty} role="alert"><h2>Seus cartões estão indisponíveis</h2><p>{erro}</p><button type="button" className={styles.primary} onClick={() => void carregar()}>Tentar novamente</button></div>
          ) : cards.length === 0 ? (
            <div className={styles.empty}>
              <Image className={styles.emptyMascot} src="/auth/caipo-blink.svg" alt="" width={211.378} height={240.291} />
              <Image className={styles.emptyMascotCompact} src="/design-caipo/flashcards-empty.svg" alt="" width={54.876} height={62.382} />
              <div><h2>Crie seu primeiro flashcard</h2><p>Coloque uma pergunta de um lado e a resposta do outro.</p></div>
              <button data-tutorial="flashcards-criar" type="button" className={styles.primary} disabled={!podeCriar} onClick={abrirCadastro}>Adicionar flashcard</button>
            </div>
          ) : (
            <>
              <div className={styles.toolbar}>
                <div className={styles.search} data-has-query={Boolean(busca)}><label htmlFor="flashcards-busca">Buscar</label><input id="flashcards-busca" type="search" value={busca} onChange={event => setBusca(event.target.value)} placeholder="Pergunta ou resposta" /></div>
                <div className={styles.filterDesktop}>
                  <span id="flashcards-filtro">Matéria</span>
                  <button type="button" className={styles.subjectSelect} aria-labelledby="flashcards-filtro flashcards-filtro-valor" aria-haspopup="dialog" onClick={() => setFiltroAberto(true)}><span id="flashcards-filtro-valor">Todas as matérias</span></button>
                </div>
                <div className={styles.filterActions}>
                  {materiaAtual && <button type="button" className={styles.filterTag} onClick={() => setFiltroMateria('all')} aria-label={`Remover filtro ${materiaAtual}`}>{materiaAtual} <span aria-hidden="true">×</span></button>}
                  <button type="button" className={styles.filterButton} onClick={() => setFiltroAberto(true)} aria-haspopup="dialog">{materiaAtual ? 'Alterar matéria' : <>Todas as matérias <span aria-hidden="true">▾</span></>}</button>
                </div>
                <button type="button" data-tutorial="flashcards-estudar" className={`${styles.primary} ${styles.studyDesktop}`} disabled={filtrados.length === 0} onClick={estudar}>{textoEstudar}</button>
                {materiaAtual && <span className={styles.filteredCount}>{contagem}</span>}
              </div>
              <div className={styles.studyBar}><span>{contagem}</span><button type="button" data-tutorial="flashcards-estudar" className={styles.studyButton} disabled={filtrados.length === 0} onClick={estudar}>{textoEstudar}</button></div>
              {filtrados.length === 0 ? <div className={styles.empty}><h2>Nenhum cartão encontrado</h2><p>Tente outra busca ou escolha uma matéria diferente.</p><button type="button" className={styles.secondary} onClick={() => { setBusca(''); setFiltroMateria('all'); }}>Limpar filtros</button></div> : (
                <div className={`${styles.tableScroll} caipo-content-in`}>
                <div className={styles.grid}>
                  <div className={styles.tableHeading}><span>Pergunta</span><span>Matéria</span></div>
                  {filtrados.map(card => (
                    <article key={card.id} className={styles.card} aria-label={card.pergunta}>
                      <span className={styles.subject}>{card.materia || 'Geral'}</span>
                      <p className={styles.cardQuestion}>{card.pergunta}</p>
                      <div className={styles.cardActions}>
                        <button type="button" className={styles.editAction} onClick={() => setEditor({ card })}>Editar</button>
                        <button type="button" className={styles.deleteAction} aria-label="Excluir flashcard" onClick={() => setExcluirCard(card)}><Image src="/design-caipo/delete.svg" alt="" width={17} height={17} /></button>
                        <button type="button" className={styles.moreAction} onClick={event => abrirOpcoes(card, event.currentTarget)} aria-haspopup="dialog" aria-label="Mais opções"><span>Mais opções</span><i aria-hidden="true">···</i></button>
                      </div>
                    </article>
                  ))}
                </div>
                </div>
              )}
              <p className={styles.capacity}>{contagem}</p>
            </>
          )}
          </div>
        </section>
      )}
      {filtroAberto && <FlashcardMenu id="flashcard-filtro-titulo" title="Filtrar por matéria" variant="filter" onClose={() => setFiltroAberto(false)}>
        <div className={styles.filterOptions}>
          {opcoesFiltro.map(opcao => <button key={opcao.valor} type="button" aria-pressed={filtroAtual === opcao.valor} onClick={() => { setFiltroMateria(opcao.valor); setFiltroAberto(false); }}>{opcao.titulo}</button>)}
        </div>
      </FlashcardMenu>}
      {opcoesCard && <FlashcardMenu id="flashcard-opcoes-titulo" title="Opções do flashcard" variant="options" style={opcoesCard.style} onClose={() => setOpcoesCard(null)}>
        <div className={styles.optionActions}>
          <button type="button" className={styles.secondary} onClick={() => { setEditor({ card: opcoesCard.card }); setOpcoesCard(null); }}>Editar cartão</button>
          <button type="button" className={styles.danger} onClick={() => { setExcluirCard(opcoesCard.card); setOpcoesCard(null); }}>Excluir cartão</button>
        </div>
      </FlashcardMenu>}
      {editor && <FlashcardEditor card={editor.card} materias={materias} vagasDisponiveis={vagasDisponiveis} aguardeSegundos={aguardeSegundos} onSave={salvar} onSaveMany={salvarMuitos} onClose={() => setEditor(null)} />}
      {excluirCard && <ConfirmarExclusao card={excluirCard} onDelete={excluir} onClose={() => setExcluirCard(null)} />}
    </div>
  );
}
