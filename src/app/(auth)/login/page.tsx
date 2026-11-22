'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthTitle from '@/components/auth/AuthTitle';
import AuthPasswordField from '@/components/auth/AuthPasswordField';
import AuthLayout from '@/components/auth/AuthLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { criarEsperaLogin, formatarEsperaLogin, lerEsperaLogin, LOGIN_MAX_ATTEMPTS, LOGIN_WAIT_STORAGE_KEY, type LoginWait } from '@/lib/login-policy';

type LoginErro = {
  mensagem: string;
  tipo: 'email' | 'senha' | 'campos' | 'credenciais' | 'espera' | 'geral';
};

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const { notificarSucesso } = useNotificacao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<LoginErro | null>(null);
  const [loading, setLoading] = useState(false);
  const enviandoRef = useRef(false);
  const [espera, setEspera] = useState<LoginWait | null>(null);
  const [agora, setAgora] = useState(0);
  const protecaoAtual = espera?.email === email.trim().toLowerCase() ? espera : null;
  const aguardeSegundos = protecaoAtual ? Math.max(0, Math.ceil((protecaoAtual.liberadoEm - agora) / 1000)) : 0;
  const tentativasRestantes = protecaoAtual && !(protecaoAtual.bloqueado && aguardeSegundos === 0) ? protecaoAtual.tentativasRestantes : LOGIN_MAX_ATTEMPTS;
  const mostrarTentativas = tentativasRestantes <= LOGIN_MAX_ATTEMPTS - 2;
  const credenciaisIncorretas = erro?.tipo === 'credenciais';
  const camposAusentes = erro?.tipo === 'campos';
  const emailInvalido = erro?.tipo === 'email' || camposAusentes || credenciaisIncorretas;
  const senhaInvalida = erro?.tipo === 'senha' || camposAusentes || credenciaisIncorretas;

  useEffect(() => {
    void Promise.resolve().then(() => {
      try { const saved = lerEsperaLogin(sessionStorage.getItem(LOGIN_WAIT_STORAGE_KEY)); if (saved) { setEspera(saved); setAgora(Date.now()); } } catch { /* O servidor mantém os limites mesmo sem armazenamento no navegador. */ }
    });
  }, []);

  useEffect(() => {
    if (!espera) return;
    const atualizar = () => {
      const instante = Date.now(); setAgora(instante);
      if (instante >= espera.liberadoEm) {
        window.clearInterval(timer);
        setErro(atual => atual?.tipo === 'espera' ? null : atual);
      }
    };
    const timer = window.setInterval(atualizar, 1000);
    window.addEventListener('focus', atualizar);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', atualizar); };
  }, [espera]);

  useEffect(() => {
    const hash = window.location.hash;
    const hashParams = new URLSearchParams(hash.slice(1));
    const queryParams = new URLSearchParams(window.location.search);
    if (hashParams.get('type') === 'recovery' || hashParams.has('error_code')) {
      router.replace(`/redefinir-senha${hash}`);
    } else if (queryParams.has('error_code')) {
      router.replace(`/redefinir-senha?${new URLSearchParams({ error_code: queryParams.get('error_code') ?? '' })}`);
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviandoRef.current || aguardeSegundos > 0) return;
    setErro(null);

    const emailNormalizado = email.trim().toLowerCase();
    const focar = (id: string) => e.currentTarget.querySelector<HTMLElement>(`#${id}`)?.focus();
    if (!emailNormalizado && !senha) {
      setErro({ tipo: 'campos', mensagem: 'Informe seu e-mail e sua senha.' });
      focar('login-email');
      return;
    }
    if (emailNormalizado.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)) {
      setErro({ tipo: 'email', mensagem: emailNormalizado ? 'Informe um e-mail válido.' : 'Informe seu e-mail.' });
      focar('login-email');
      return;
    }
    if (!senha || senha.length > 1024) {
      setErro({ tipo: 'senha', mensagem: senha ? 'Informe uma senha de até 1.024 caracteres.' : 'Informe sua senha.' });
      focar('login-senha');
      return;
    }

    enviandoRef.current = true;
    setLoading(true);
    try {
      const result = await login(emailNormalizado, senha);
      if (result.error) {
        setErro({
          tipo: result.status === 401 ? 'credenciais' : result.status === 429 ? 'espera' : 'geral',
          mensagem: result.error,
        });
        if (result.protecao) {
          const instante = Date.now();
          const registro = criarEsperaLogin(emailNormalizado, result.protecao, instante);
          setEspera(registro); setAgora(instante);
          try { sessionStorage.setItem(LOGIN_WAIT_STORAGE_KEY, JSON.stringify(registro)); } catch { /* A espera continua na memória e no servidor. */ }
        }
        return;
      }
      setEspera(null);
      try { sessionStorage.removeItem(LOGIN_WAIT_STORAGE_KEY); } catch { /* Sem armazenamento, a sessão ainda pode ser concluída. */ }
      notificarSucesso('Login realizado com sucesso!');
      router.push(result.primeiro_acesso ? '/onboarding' : '/dashboard');
    } catch {
      setErro({ tipo: 'geral', mensagem: 'Não foi possível entrar. Verifique sua conexão e tente novamente.' });
    } finally {
      enviandoRef.current = false;
      setLoading(false);
    }
  };


  return (
    <AuthLayout variant="login" expression={credenciaisIncorretas ? 'surprised' : undefined}>
      <form method="post" onSubmit={handleSubmit} className="auth-form" aria-busy={loading} noValidate>
        <AuthTitle title="Login" description={credenciaisIncorretas ? 'Confira o e-mail e a senha.' : 'Entre para continuar seus estudos.'} />
        <div className="auth-fields">
          <div className="auth-form-field">
            <label className="auth-form-label" htmlFor="login-email">E-mail</label>
            <input id="login-email" name="email" className="auth-form-input" type="email" autoComplete="email" maxLength={254} value={email} onChange={e => { setEmail(e.target.value); setErro(null); }} placeholder="Digite seu e-mail" aria-invalid={emailInvalido} aria-describedby={emailInvalido ? 'login-erro' : undefined} required />
          </div>
          <div className="auth-form-field">
            <AuthPasswordField id="login-senha" label="Senha" value={senha} onChange={valor => { setSenha(valor); setErro(null); }} invalid={senhaInvalida} describedBy={senhaInvalida ? 'login-erro' : undefined} required />
          </div>
        </div>
        {erro && <p className="auth-form-error" id="login-erro" role="alert">{erro.mensagem}</p>}
        {mostrarTentativas && <p className="auth-login-help" id="login-protecao">Você tem {tentativasRestantes} {tentativasRestantes === 1 ? 'tentativa restante' : 'tentativas restantes'}.</p>}
        <div className="auth-form-row"><Link href="/recuperar-senha" className="auth-form-link">Esqueci a senha</Link></div>
        <div className="auth-form-actions">
          <button type="submit" disabled={loading || aguardeSegundos > 0} aria-describedby={mostrarTentativas ? 'login-protecao' : undefined} className="auth-form-button">{loading ? 'Entrando...' : aguardeSegundos > 0 ? `Tente em ${formatarEsperaLogin(aguardeSegundos)}` : 'Entrar'}</button>
          <div className="auth-form-footer"><Link href="/cadastro" className="auth-form-link">Criar uma conta&nbsp; →</Link></div>
        </div>
      </form>
    </AuthLayout>
  );
}
