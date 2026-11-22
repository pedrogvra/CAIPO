'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { CronogramaCompleto, Materia } from '@/types/cronograma';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import styles from './ExportarCronogramaPdf.module.css';
import dialogStyles from './StudyDialog.module.css';

interface Props {
  cronograma: CronogramaCompleto;
  materias: Materia[];
}

export default function ExportarCronogramaPdf({ cronograma, materias }: Props) {
  const { notificarSucesso } = useNotificacao();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const enviandoRef = useRef(false);
  const tituloId = useId();
  const descricaoId = useId();
  const formatoId = useId();
  const [aberto, setAberto] = useState(false);
  const [orientacao, setOrientacao] = useState<'horizontal' | 'vertical'>('horizontal');
  const [decorado, setDecorado] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (aberto && !dialog?.open) dialog?.showModal();
    if (!aberto && dialog?.open) dialog.close();
  }, [aberto]);

  const fechar = () => {
    if (enviandoRef.current) return;
    setAberto(false);
    setErro('');
  };

  const baixar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setGerando(true);
    setErro('');
    try {
      const { baixarCronogramaPdf } = await import('@/lib/cronograma-pdf');
      await baixarCronogramaPdf(cronograma, materias, { orientacao, decorado });
      setAberto(false);
      notificarSucesso('Download do cronograma em PDF iniciado!');
    } catch {
      setErro('Não foi possível gerar o PDF. Tente novamente.');
    } finally {
      enviandoRef.current = false;
      setGerando(false);
    }
  };

  return (
    <>
      <button data-tutorial="cronograma-pdf" type="button" className={styles.exportButton} disabled={gerando} onClick={() => { setErro(''); setAberto(true); }}>
        Exportar PDF
      </button>

      <dialog ref={dialogRef} className={dialogStyles.dialog + ' ' + styles.dialog} aria-labelledby={tituloId} aria-describedby={descricaoId}
        onCancel={event => { event.preventDefault(); fechar(); }} onClose={() => setAberto(false)}>
        <form method="post" onSubmit={baixar} aria-busy={gerando}>
          <div className={dialogStyles.heading}>
            <h2 id={tituloId}>Exportar cronograma</h2>
            <button type="button" className={dialogStyles.close + ' ' + styles.close} aria-label="Fechar opções de PDF" disabled={gerando} onClick={fechar} />
          </div>
          <p id={descricaoId} className={dialogStyles.description}>Escolha a orientação antes de baixar.</p>

          <div className={styles.settings}>
            <div className={styles.options}>
              <fieldset className={styles.orientation} disabled={gerando}>
                <legend className="sr-only">Orientação da página</legend>
                <div className={styles.choices}>
                  {(['horizontal', 'vertical'] as const).map(item => (
                    <label key={item} className={styles.choice}>
                      <input type="radio" name={`orientacao-${formatoId}`} value={item} checked={orientacao === item} onChange={() => { setOrientacao(item); setErro(''); }} />
                      <span>{item === 'horizontal' ? 'Paisagem' : 'Retrato'}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
    
              <label className={styles.choice + ' ' + styles.decoration}>
                <input type="checkbox" checked={decorado} disabled={gerando} onChange={event => { setDecorado(event.target.checked); setErro(''); }} />
                <span>Incluir ilustrações</span>
              </label>
            </div>
            <div className={styles.preview} aria-hidden="true">
              <div className={styles.page} data-orientation={orientacao} data-decoration={decorado}>
                <div className={styles.previewTitle} />
                <div className={styles.previewGrid}>
                  {Array.from({ length: orientacao === 'horizontal' ? 6 : 4 }, (_, index) => <div key={index}><span /><span /></div>)}
                </div>
              </div>
            </div>
          </div>
          {erro && <p className={styles.error} role="alert">{erro}</p>}
          {gerando && <p className={styles.progress} role="status">Preparando seu PDF...</p>}
          <div className={dialogStyles.actions + ' ' + styles.actions}>
            <button type="button" className={dialogStyles.secondary} disabled={gerando} onClick={fechar}>Cancelar</button>
            <button type="submit" className={dialogStyles.primary} disabled={gerando}>{gerando ? 'Gerando PDF...' : 'Exportar PDF'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
