'use client';

import { useState } from 'react';
import Link from 'next/link';
import AuthTitle from '@/components/auth/AuthTitle';
import AuthLayout from '@/components/auth/AuthLayout';

type Estado = 'formulario' | 'confirmacao';

export default function RecuperarSenhaPage() {
  const [estado, setEstado] = useState<Estado>('formulario');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErro('');

    const emailNormalizado = email.trim();
    if (!emailNormalizado) { setErro('Informe seu e-mail.'); return; }
    if (emailNormalizado.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)) { setErro('E-mail inválido.'); return; }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/recuperar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNormalizado }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setErro(data.error || 'Não foi possível enviar o e-mail de recuperação. Tente novamente.');
        return;
      }
      setEstado('confirmacao');
    } catch (error) {
      console.error('Erro ao solicitar recuperação de senha:', error);
      setErro('Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
  };


  return (
    <AuthLayout variant="recovery">
        {estado === 'formulario' ? (
          <form method="post" onSubmit={handleSubmit} className="auth-form auth-form--recovery" aria-busy={loading}>
            <AuthTitle title="Recupere sua senha" description="Informe o e-mail que você usou no cadastro." />
            <div className="auth-fields">
              <div className="auth-form-field">
                <label className="auth-form-label" htmlFor="recuperar-email">E-mail</label>
                <input id="recuperar-email" name="email" className="auth-form-input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Digite seu e-mail" />
              </div>
            </div>
            {erro && <div className="auth-form-error" role="alert">{erro}</div>}
            <div className="auth-form-actions">
              <button type="submit" disabled={loading} className="auth-form-button">{loading ? 'Enviando...' : 'Enviar link'}</button>
              <div className="auth-form-footer"><Link href="/login" className="auth-form-link">←&nbsp; Voltar ao login</Link></div>
            </div>
          </form>
        ) : (
          <div className="auth-form auth-form--confirmation">
            <AuthTitle title="Confira seu e-mail" description="Se houver uma conta cadastrada, você receberá um link para criar outra senha. Confira também a pasta de spam." status />
            <div className="auth-form-actions">
              <Link href="/login" className="auth-form-button">Voltar ao login</Link>
              <div className="auth-form-footer"><button type="button" onClick={() => { setErro(''); setEstado('formulario'); }} className="auth-form-link">Alterar o e-mail</button></div>
            </div>
          </div>
        )}
    </AuthLayout>
  );
}
