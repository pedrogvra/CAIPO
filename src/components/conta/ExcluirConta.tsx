'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { guardarConfirmacaoPendente } from '@/lib/notificacoes';
import PainelDialogo from './PainelDialogo';
import controles from './PainelDialogo.module.css';
import styles from './ExcluirConta.module.css';

export default function ExcluirConta({ className }: { className?: string }) {
  const { excluirConta } = useAuth();
  const enviandoRef = useRef(false);
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState('');
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');

  const cancelar = () => {
    if (enviandoRef.current) return;
    setAberto(false);
    setSenha('');
    setSenhaVisivel(false);
    setErro('');
  };

  const confirmar = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enviandoRef.current || !senha) return;
    enviandoRef.current = true;
    setExcluindo(true);
    setErro('');
    let concluido = false;
    try {
      const resultado = await excluirConta(senha);
      if (resultado.error) {
        setErro(resultado.error);
        return;
      }
      concluido = true;
      guardarConfirmacaoPendente('conta-excluida');
      // A full navigation also discards account-specific state held by the app layout.
      window.location.replace('/login');
    } catch {
      setErro('Não foi possível excluir sua conta. Tente novamente.');
    } finally {
      if (!concluido) {
        enviandoRef.current = false;
        setExcluindo(false);
      }
    }
  };

  return (
    <section className={className} aria-labelledby="configuracoes-conta-titulo">
      <h2 id="configuracoes-conta-titulo">Conta</h2>
      <p>A exclusão remove seu perfil e seu histórico.</p>
      <button type="button" className={`${controles.botao} ${controles.perigo}`} onClick={() => setAberto(true)}>
        Excluir minha conta
      </button>

      {aberto && (
        <PainelDialogo titulo="Excluir minha conta?" className={styles.dialogo} fechar={cancelar} bloqueado={excluindo}>
          <p className={controles.texto}>Sua conta, seu cronograma e seu histórico serão apagados permanentemente.</p>
          <form method="post" className={styles.formulario} onSubmit={confirmar} aria-busy={excluindo}>
            <div className={styles.campo}>
              <label htmlFor="excluir-conta-senha">Confirme sua senha</label>
              <div className={styles.entrada}>
                <input
                  id="excluir-conta-senha"
                  className={controles.campo}
                  type={senhaVisivel ? 'text' : 'password'}
                  placeholder="Digite sua senha atual"
                  autoComplete="current-password"
                  required
                  maxLength={1024}
                  disabled={excluindo}
                  value={senha}
                  onChange={event => {
                    setSenha(event.target.value);
                    setErro('');
                  }}
                  aria-describedby={erro ? 'excluir-conta-erro' : undefined}
                />
                <button type="button" aria-label={senhaVisivel ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={senhaVisivel} onClick={() => setSenhaVisivel(visivel => !visivel)}>
                  <Image src="/configuracoes/mostrar-senha.svg" width={18} height={18} alt="" />
                </button>
              </div>
              {erro && <p id="excluir-conta-erro" className={styles.erro} role="alert">{erro}</p>}
            </div>
            <div className={`${controles.acoes} ${styles.acoes}`}>
              <button type="button" className={`${controles.botao} ${controles.secundario}`} onClick={cancelar} disabled={excluindo}>Cancelar</button>
              <button type="submit" className={`${controles.botao} ${controles.perigo}`} disabled={excluindo || !senha} aria-busy={excluindo}>
                {excluindo ? 'Excluindo...' : 'Excluir conta'}
              </button>
            </div>
          </form>
        </PainelDialogo>
      )}
    </section>
  );
}
