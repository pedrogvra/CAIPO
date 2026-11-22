'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Image from 'next/image';
import ExcluirConta from '@/components/conta/ExcluirConta';
import PainelDialogo from '@/components/conta/PainelDialogo';
import controles from '@/components/conta/PainelDialogo.module.css';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import { MAX_CARACTERES_NOME, contarCaracteresNome, validarNome } from '@/lib/validacaoNome';
import { useTutorialCaipo } from '@/components/tutorial/TutorialCaipoProvider';
import { SkeletonPagina } from '@/components/layout/Carregamento';
import PreferenciasPush from '@/components/layout/PreferenciasPush';
import styles from './configuracoes.module.css';

export default function ConfiguracoesPage() {
  const router = useRouter();
  const { usuario, loading, atualizarNome, setQuestionarioConcluido } = useAuth();
  const { notificarSucesso, notificarErro } = useNotificacao();
  const tutorial = useTutorialCaipo();
  const { theme, setTheme } = useCaipoTheme();
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);
  const [perfilSalvo, setPerfilSalvo] = useState(false);
  const [refazendo, setRefazendo] = useState(false);
  const [nome, setNome] = useState<string | null>(null);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [erroNome, setErroNome] = useState('');

  useEffect(() => {
    if (!loading && !usuario) router.push('/login');
  }, [usuario, loading, router]);

  const confirmarRefazerQuestionario = async () => {
    setRefazendo(true);
    try {
      const response = await fetch('/api/questionario/progresso', { method: 'DELETE' });
      const data = await response.json().catch(() => null) as { success?: boolean } | null;
      if (!response.ok || data?.success !== true) throw new Error('Não foi possível reiniciar o questionário.');
      setQuestionarioConcluido(false);
      setMostrarConfirmacao(false);
      notificarSucesso('Questionário reiniciado com sucesso!');
      router.push('/questionario');
    } catch {
      setMostrarConfirmacao(false);
      notificarErro('Não foi possível reiniciar o questionário. Tente novamente.');
    } finally {
      setRefazendo(false);
    }
  };

  const salvarNome = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSalvandoNome(true);
    setErroNome('');

    const nomeAtualizado = nome ?? usuario?.nome ?? '';
    const erroValidacaoNome = validarNome(nomeAtualizado);
    if (erroValidacaoNome) {
      setErroNome(erroValidacaoNome);
      setSalvandoNome(false);
      return;
    }

    try {
      const resultado = await atualizarNome(nomeAtualizado);
      if (resultado.error) {
        setErroNome(resultado.error);
      } else {
        setNome(null);
        setPerfilSalvo(true);
      }
    } catch {
      setErroNome('Não foi possível atualizar o nome. Tente novamente.');
    } finally {
      setSalvandoNome(false);
    }
  };

  if (loading || !usuario) return <SkeletonPagina pagina="configuracoes" />;

  const nomeExibido = nome ?? usuario.nome;
  const botoesAparencia = [
    { id: 'light', nome: 'Claro', arquivo: 'claro' },
    { id: 'dark', nome: 'Escuro', arquivo: 'escuro' },
  ] as const;

  return (
    <div className={`${styles.pagina} caipo-content-in`} data-estudo="configuracoes">
      <header className={styles.titulo}>
        <h1>Configurações</h1>
        <p>Perfil, tutorial e preferências de estudo.</p>
      </header>

      <div className={styles.colunaPerfil}>
        <section className={`${styles.cartao} ${styles.perfil}`} aria-labelledby="titulo-perfil">
          <h2 id="titulo-perfil">Meu perfil</h2>
          <form onSubmit={salvarNome} className={styles.formulario}>
            <div className={styles.campo}>
              <label htmlFor="nome-perfil">Nome</label>
              <input
                id="nome-perfil"
                className={controles.campo}
                type="text"
                autoComplete="name"
                value={nomeExibido}
                onChange={event => {
                  setNome(event.target.value);
                  setErroNome(event.target.value.trim() ? validarNome(event.target.value) ?? '' : '');
                }}
                required
                aria-invalid={erroNome ? true : undefined}
                aria-describedby={erroNome ? 'nome-perfil-erro nome-perfil-limite' : undefined}
              />
              {erroNome && (
                <div className={styles.erroNome}>
                  <p id="nome-perfil-erro" role="alert">{erroNome}</p>
                  <span id="nome-perfil-limite">{contarCaracteresNome(nomeExibido)}/{MAX_CARACTERES_NOME}</span>
                </div>
              )}
            </div>
            <div className={styles.campo}>
              <label htmlFor="email-perfil">E-mail</label>
              <input id="email-perfil" className={controles.campo} type="email" value={usuario.email} readOnly />
            </div>
            <button
              className={`${controles.botao} ${controles.principal}`}
              type="submit"
              aria-busy={salvandoNome}
              disabled={salvandoNome || !nomeExibido.trim() || nomeExibido.trim() === usuario.nome}
            >
              {salvandoNome ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        </section>

        <section className={`${styles.cartao} ${styles.preferencias}`} aria-labelledby="titulo-preferencias">
          <h2 id="titulo-preferencias">Preferências de estudo</h2>
          <p>Você pode responder ao questionário novamente.</p>
          <button className={`${controles.botao} ${controles.secundario}`} type="button" onClick={() => setMostrarConfirmacao(true)}>
            Refazer questionário
          </button>
        </section>
      </div>

      <section className={`${styles.cartao} ${styles.aparencia}`} aria-labelledby="titulo-aparencia">
        <h2 id="titulo-aparencia">Aparência</h2>
        <div className={styles.temas} role="group" aria-labelledby="titulo-aparencia">
          {botoesAparencia.map(({ id, nome, arquivo }) => (
            <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
              <Image src={`/configuracoes/${arquivo}-${theme === id ? 'ativo' : 'inativo'}.svg`} width={17} height={17} alt="" />
              {nome}
            </button>
          ))}
        </div>
      </section>

      <div className={styles.colunaConta}>
        <section className={`${styles.cartao} ${styles.tutorial}`} aria-labelledby="titulo-tutorial" data-tutorial="configuracoes-tutorial">
          <h2 id="titulo-tutorial">Tutorial</h2>
          <p>Relembre como usar seu espaço de estudos.</p>
          <button
            type="button"
            className={`${controles.botao} ${controles.secundario}`}
            disabled={!tutorial?.disponivel || tutorial.ativo}
            onClick={() => tutorial?.iniciar()}
          >
            Rever tutorial
          </button>
        </section>
        <ExcluirConta className={`${styles.cartao} ${styles.conta}`} />
      </div>
      <PreferenciasPush usuario={usuario.id} className={`${styles.cartao} ${styles.notificacoes}`} />

      {perfilSalvo && (
        <PainelDialogo titulo="Perfil salvo" className={styles.confirmacao} fechar={() => setPerfilSalvo(false)}>
          <p className={controles.texto}>Suas alterações já aparecem no perfil.</p>
          <div className={`${controles.acoes} ${styles.acoesDialogo}`}>
            <button className={`${controles.botao} ${controles.secundario}`} type="button" onClick={() => setPerfilSalvo(false)}>Voltar</button>
          </div>
        </PainelDialogo>
      )}
      {mostrarConfirmacao && (
        <PainelDialogo titulo="Refazer questionário?" className={styles.confirmacao} fechar={() => setMostrarConfirmacao(false)} bloqueado={refazendo}>
          <p className={controles.texto}>Seu questionário anterior será apagado para você responder novamente.</p>
          <div className={`${controles.acoes} ${styles.acoesDialogo}`}>
            <button className={`${controles.botao} ${controles.secundario}`} type="button" disabled={refazendo} onClick={() => setMostrarConfirmacao(false)}>Cancelar</button>
            <button className={`${controles.botao} ${controles.principal}`} type="button" aria-busy={refazendo} disabled={refazendo} onClick={confirmarRefazerQuestionario}>
              {refazendo ? 'Preparando...' : 'Refazer questionário'}
            </button>
          </div>
        </PainelDialogo>
      )}
    </div>
  );
}
