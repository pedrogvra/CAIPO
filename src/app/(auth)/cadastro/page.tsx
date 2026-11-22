'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthTitle from '@/components/auth/AuthTitle';
import AuthPasswordField from '@/components/auth/AuthPasswordField';
import AuthLayout from '@/components/auth/AuthLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { MAX_CARACTERES_NOME, contarCaracteresNome, validarNome } from '@/lib/validacaoNome';
import { validarSenha } from '@/lib/validacaoSenha';

export default function CadastroPage() {
  const router = useRouter();
  const { cadastro } = useAuth();
  const { notificarSucesso } = useNotificacao();
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar_senha, setConfirmarSenha] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    if (!email || !nome || !senha || !confirmar_senha) {
      setErro('Preencha todos os campos.');
      return;
    }
    const erroValidacaoNome = validarNome(nome);
    if (erroValidacaoNome) {
      setErro(erroValidacaoNome);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErro('E-mail inválido.');
      return;
    }
    const erroSenha = validarSenha(senha);
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }
    if (senha !== confirmar_senha) {
      setErro('As senhas não coincidem.');
      return;
    }

    setLoading(true);
    try {
      const result = await cadastro(email, nome, senha, confirmar_senha);
      if (result.error) {
        setErro(result.error);
        return;
      }
      notificarSucesso('Conta criada com sucesso!');
      router.push('/onboarding');
    } catch {
      setErro('Não foi possível criar sua conta. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
  };


  return (
    <AuthLayout variant="cadastro">
      <form method="post" onSubmit={handleSubmit} className="auth-form" aria-busy={loading}>
        <AuthTitle title="Crie sua conta" description="Organize seus estudos no seu ritmo." />
        <div className="auth-fields">
          <div className="auth-form-field">
            <label className="auth-form-label" htmlFor="cadastro-nome">Nome completo</label>
            <input id="cadastro-nome" name="nome" className="auth-form-input" type="text" autoComplete="name" value={nome} onChange={e => {
              setNome(e.target.value);
              setErro(e.target.value.trim() ? validarNome(e.target.value) ?? '' : '');
            }} placeholder="Ana Costa" aria-describedby="nome-contagem" />
            <span id="nome-contagem" className="auth-field-help">{contarCaracteresNome(nome)}/{MAX_CARACTERES_NOME}</span>
          </div>
          <div className="auth-form-field">
            <label className="auth-form-label" htmlFor="cadastro-email">E-mail</label>
            <input id="cadastro-email" name="email" className="auth-form-input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Digite seu e-mail" />
          </div>
          <div className="auth-form-field">
            <AuthPasswordField id="cadastro-senha" label="Senha" value={senha} onChange={setSenha} autoComplete="new-password" describedBy="senha-requisitos" />
            <span id="senha-requisitos" className="auth-field-help">Mínimo de 8 caracteres, com uma letra e um dígito.</span>
          </div>
          <div className="auth-form-field">
            <AuthPasswordField id="cadastro-confirmacao" label="Confirme a senha" value={confirmar_senha} onChange={setConfirmarSenha} autoComplete="new-password" placeholder="Digite novamente" />
          </div>
        </div>
        {erro && <div className="auth-form-error" role="alert">{erro}</div>}
        <div className="auth-form-actions">
          <button type="submit" disabled={loading} className="auth-form-button">{loading ? 'Criando conta...' : 'Criar conta'}</button>
          <div className="auth-form-footer"><Link href="/login" className="auth-form-link">Já tenho conta&nbsp; →</Link></div>
        </div>
      </form>
    </AuthLayout>
  );
}
