'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AuthPasswordField from '@/components/auth/AuthPasswordField';
import AuthTitle from '@/components/auth/AuthTitle';
import AuthLayout from '@/components/auth/AuthLayout';
import { Spinner } from '@/components/layout/Carregamento';
import { createRecoveryClient } from '@/utils/supabase/client';
import { validarSenha } from '@/lib/validacaoSenha';

type Estado = 'validando' | 'pronto' | 'concluido' | 'invalido';
type ClienteRecuperacao = ReturnType<typeof createRecoveryClient>;

async function validarLink(): Promise<ClienteRecuperacao | null> {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (hash.has('error_code') || query.has('error_code') || hash.get('type') !== 'recovery' || !accessToken || !refreshToken) {
    return null;
  }

  const client = createRecoveryClient();
  const { data, error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  return !error && data.session ? client : null;
}

export default function RedefinirSenhaPage() {
  const [estado, setEstado] = useState<Estado>('validando');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);
  const clientRef = useRef<ClienteRecuperacao | null>(null);
  const validacaoRef = useRef<Promise<ClienteRecuperacao | null> | null>(null);

  useEffect(() => {
    let active = true;
    validacaoRef.current ??= validarLink().catch(() => null);
    const finalizar = (client: ClienteRecuperacao | null) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      window.history.replaceState(window.history.state, '', window.location.pathname);
      if (client) {
        clientRef.current = client;
        setEstado('pronto');
      } else {
        setErro('Este link expirou ou não é mais válido. Solicite um novo e-mail de recuperação.');
        setEstado('invalido');
      }
    };
    const timeout = window.setTimeout(() => finalizar(null), 10000);
    void validacaoRef.current.then(finalizar);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const client = clientRef.current;
    if (!client || loading) return;
    setErro('');

    const erroValidacao = validarSenha(senha);
    if (erroValidacao) {
      setErro(erroValidacao);
      return;
    }
    if (senha !== confirmarSenha) {
      setErro('As senhas não coincidem.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await client.auth.updateUser({ password: senha });
      if (error) {
        setErro(error.code === 'same_password'
          ? 'Escolha uma senha diferente da anterior.'
          : 'Não foi possível atualizar sua senha. Solicite um novo link e tente novamente.');
        return;
      }
      clientRef.current = null;
      void client.auth.signOut({ scope: 'local' }).catch(() => {});
      setEstado('concluido');
    } catch {
      setErro('Não foi possível atualizar sua senha. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout variant="recovery" expression={estado === 'concluido' ? 'success' : undefined}>
      {estado === 'validando' && (
        <div className="auth-form auth-form--recovery">
          <AuthTitle title="Crie uma nova senha" />
          <Spinner label="Validando seu link de recuperação" className="caipo-spinner-inline" />
          <Link href="/login" className="auth-form-link">←&nbsp; Voltar ao login</Link>
        </div>
      )}
      {estado === 'pronto' && (
        <form method="post" onSubmit={handleSubmit} className="auth-form auth-form--recovery" aria-busy={loading}>
          <AuthTitle title="Crie uma nova senha" description="Use 8 ou mais caracteres, com uma letra e um número." />
          <div className="auth-fields">
            <div className="auth-form-field">
              <AuthPasswordField id="nova-senha" label="Nova senha" value={senha} onChange={setSenha} autoComplete="new-password" placeholder="Digite a nova senha" required />
            </div>
            <div className="auth-form-field">
              <AuthPasswordField id="confirmar-senha" label="Confirme a senha" value={confirmarSenha} onChange={setConfirmarSenha} autoComplete="new-password" placeholder="Digite novamente" required />
            </div>
          </div>
          {erro && <p className="auth-form-error" role="alert">{erro}</p>}
          <div className="auth-form-actions">
            <button type="submit" disabled={loading} className="auth-form-button">
              {loading ? 'Salvando...' : 'Salvar senha'}
            </button>
            <div className="auth-form-footer"><Link href="/login" className="auth-form-link">←&nbsp; Voltar ao login</Link></div>
          </div>
        </form>
      )}
      {estado === 'invalido' && (
        <div className="auth-form auth-form--recovery">
          <AuthTitle title="Crie uma nova senha" />
          <p className="auth-form-error" role="alert">{erro}</p>
          <Link href="/recuperar-senha" className="auth-form-button">Solicitar novo link</Link>
        </div>
      )}
      {estado === 'concluido' && (
        <div className="auth-form auth-form--password-complete">
          <AuthTitle title="Senha redefinida" description="Agora você pode entrar com a nova senha." status />
          <Link href="/login" className="auth-form-button">Voltar ao login</Link>
        </div>
      )}
    </AuthLayout>
  );
}
