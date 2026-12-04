'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Usuario } from '@/types/usuario';
import { lerProtecaoLogin, type LoginProtection } from '@/lib/login-policy';
import { limparConversa } from '@/lib/caipo-conversa-storage';
import { desativarPush, sincronizarFusoPush } from '@/lib/push-client';

export type QuestionarioStatus = 'loading' | 'pendente' | 'concluido' | 'erro' | 'idle';

interface AuthContextType {
  usuario: Usuario | null;
  loading: boolean;
  questionarioStatus: QuestionarioStatus;
  refreshQuestionario: () => Promise<void>;
  setQuestionarioConcluido: (concluido: boolean) => void;
  login: (email: string, senha: string) => Promise<{ error?: string; status?: number; primeiro_acesso?: boolean; protecao?: LoginProtection }>;
  cadastro: (email: string, nome: string, senha: string, confirmar_senha: string) => Promise<{ error?: string }>;
  atualizarNome: (nome: string) => Promise<{ error?: string }>;
  excluirConta: (senha: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  refreshUsuario: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function usuarioValido(value: unknown): value is Usuario {
  if (typeof value !== 'object' || value === null) return false;
  const usuario = value as Record<string, unknown>;
  return ['id', 'nome', 'email'].every(campo => typeof usuario[campo] === 'string' && usuario[campo].trim().length > 0);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true);
  const [falhaSessao, setFalhaSessao] = useState(false);
  const [questionarioStatus, setQuestionarioStatus] = useState<QuestionarioStatus>('loading');
  const questionarioRequestId = useRef(0);
  const sessaoRequestId = useRef(0);
  const consultaSessao = useRef<AbortController | null>(null);

  const loadQuestionarioStatus = useCallback(async () => {
    const requestId = ++questionarioRequestId.current;
    try {
      const response = await fetch('/api/questionario/progresso');
      if (!response.ok) throw new Error(`Questionário progress request failed (${response.status})`);
      const data = await response.json();
      if (requestId === questionarioRequestId.current) {
        setQuestionarioStatus(data.progresso?.concluido === true ? 'concluido' : 'pendente');
      }
    } catch (error) {
      console.error('Erro ao verificar conclusão do questionário:', error);
      if (requestId === questionarioRequestId.current) setQuestionarioStatus('erro');
    }
  }, []);

  const refreshQuestionario = useCallback(async () => {
    setQuestionarioStatus('loading');
    await loadQuestionarioStatus();
  }, [loadQuestionarioStatus]);

  const setQuestionarioConcluido = useCallback((concluido: boolean) => {
    questionarioRequestId.current += 1;
    setQuestionarioStatus(concluido ? 'concluido' : 'pendente');
  }, []);

  const refreshUsuario = useCallback(async () => {
    const requestId = ++sessaoRequestId.current;
    consultaSessao.current?.abort();
    const controller = new AbortController();
    consultaSessao.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setFalhaSessao(false);
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal });
      if (!res.ok && res.status !== 401) throw new Error('Sessão indisponível');
      const data = res.status === 401 ? { usuario: null } : await res.json();
      if (data.usuario !== null && !usuarioValido(data.usuario)) throw new Error('Sessão inválida');
      if (requestId !== sessaoRequestId.current) return;
      questionarioRequestId.current += 1;
      setQuestionarioStatus(data.usuario ? 'loading' : 'idle');
      setUsuario(data.usuario);
      setLoading(false);
    } catch {
      if (requestId === sessaoRequestId.current) setFalhaSessao(true);
    } finally {
      window.clearTimeout(timeout);
      if (consultaSessao.current === controller) consultaSessao.current = null;
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refreshUsuario);
    const restaurar = () => { void refreshUsuario(); };
    window.addEventListener('online', restaurar);
    return () => {
      sessaoRequestId.current += 1;
      consultaSessao.current?.abort();
      window.removeEventListener('online', restaurar);
    };
  }, [refreshUsuario]);

  useEffect(() => {
    if (!loading && usuario) {
      void Promise.resolve().then(loadQuestionarioStatus);
    }
  }, [usuario, loading, loadQuestionarioStatus]);

  const usuarioId = usuario?.id;
  useEffect(() => {
    if (loading || !usuarioId) return;
    const sincronizar = () => {
      void sincronizarFusoPush(usuarioId).catch(error => {
        console.error('Erro ao sincronizar o fuso das notificações:', error);
      });
    };
    sincronizar();
    window.addEventListener('focus', sincronizar);
    return () => window.removeEventListener('focus', sincronizar);
  }, [loading, usuarioId]);

  const login = async (email: string, senha: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha }),
    });
    const data = await res.json().catch(() => null) as { usuario?: unknown; error?: unknown } | null;
    if (!res.ok || !usuarioValido(data?.usuario)) {
      return { error: typeof data?.error === 'string' ? data.error : 'Não foi possível entrar. Tente novamente.', status: res.status, protecao: lerProtecaoLogin(data) ?? undefined };
    }
    sessaoRequestId.current += 1;
    consultaSessao.current?.abort();
    questionarioRequestId.current += 1;
    setQuestionarioStatus('loading');
    setUsuario(data.usuario);
    return { primeiro_acesso: data.usuario.primeiro_acesso === true };
  };

  const cadastro = async (email: string, nome: string, senha: string, confirmar_senha: string) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, nome, senha, confirmar_senha }),
    });
    const data = await res.json().catch(() => null) as { usuario?: unknown; error?: unknown } | null;
    if (!res.ok || !usuarioValido(data?.usuario)) {
      return { error: typeof data?.error === 'string' ? data.error : 'Não foi possível criar sua conta. Tente novamente.' };
    }
    sessaoRequestId.current += 1;
    consultaSessao.current?.abort();
    questionarioRequestId.current += 1;
    setQuestionarioStatus('loading');
    setUsuario(data.usuario);
    return {};
  };

  const atualizarNome = async (nome: string) => {
    const res = await fetch('/api/usuario/perfil', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome }),
    });
    const data = await res.json().catch(() => null) as { usuario?: { id?: string; nome?: string }; error?: unknown } | null;
    if (!res.ok || data?.usuario?.id !== usuario?.id || typeof data?.usuario?.nome !== 'string' || data.usuario.nome !== nome.trim()) {
      return { error: typeof data?.error === 'string' ? data.error : 'Não foi possível atualizar o nome. Tente novamente.' };
    }

    const nomeAtualizado = data.usuario.nome;
    setUsuario((current) => current ? { ...current, nome: nomeAtualizado } : current);
    return {};
  };

  const logout = async () => {
    sessaoRequestId.current += 1;
    consultaSessao.current?.abort();
    if (usuario) await desativarPush(usuario.id).catch(() => {});
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    const data = await response.json().catch(() => null) as { success?: boolean } | null;
    if (!response.ok || data?.success !== true) throw new Error('Não foi possível sair da conta. Tente novamente.');
    questionarioRequestId.current += 1;
    setQuestionarioStatus('idle');
    setUsuario(null);
  };

  const excluirConta = async (senha: string): Promise<{ error?: string }> => {
    try {
      const response = await fetch('/api/usuario/conta', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ senha, confirmacao: 'EXCLUIR' }),
      });
      const data = await response.json().catch(() => null) as { success?: boolean; error?: string } | null;
      if (response.status === 401) {
        questionarioRequestId.current += 1;
        setQuestionarioStatus('idle');
        setUsuario(null);
        return { error: 'Sua sessão expirou. Entre novamente.' };
      }
      if (!response.ok || data?.success !== true) {
        return { error: typeof data?.error === 'string' && data.error ? data.error : 'Não foi possível excluir sua conta. Tente novamente.' };
      }
      if(usuario?.id)limparConversa(usuario.id);
      questionarioRequestId.current += 1;
      setQuestionarioStatus('idle');
      setUsuario(null);
      return {};
    } catch {
      return { error: 'Não foi possível conectar. Verifique sua conexão e tente novamente.' };
    }
  };

  return (
    <AuthContext.Provider value={{ usuario, loading, questionarioStatus, refreshQuestionario, setQuestionarioConcluido, login, cadastro, atualizarNome, excluirConta, logout, refreshUsuario }}>
      {loading && falhaSessao ? (
        <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
          <p role="alert">Não foi possível verificar sua sessão agora.</p>
          <button type="button" className="auth-form-button" onClick={() => void refreshUsuario()}>Tentar novamente</button>
        </main>
      ) : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
