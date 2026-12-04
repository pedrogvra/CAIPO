'use client';

import { useEffect, useState } from 'react';
import { ativarPush, desativarPush, pushAtivo, pushDisponivel } from '@/lib/push-client';
import controles from '@/components/conta/PainelDialogo.module.css';

export default function PreferenciasPush({ usuario, className }: { usuario: string; className: string }) {
  const [ativo, setAtivo] = useState(false);
  const [disponivel, setDisponivel] = useState<boolean | null>(null);
  const [alterando, setAlterando] = useState(false);
  const [mensagem, setMensagem] = useState('');

  useEffect(() => {
    let montado = true;
    void pushAtivo(usuario).catch(() => false).then(inscrito => {
      if (!montado) return;
      setDisponivel(pushDisponivel());
      setAtivo(inscrito);
    });
    return () => { montado = false; };
  }, [usuario]);

  async function alterar() {
    setAlterando(true);
    setMensagem('');
    try {
      if (ativo) await desativarPush(usuario);
      else await ativarPush(usuario);
      setMensagem(ativo ? 'Avisos desativados neste dispositivo.' : 'Avisos ativados neste dispositivo.');
      setAtivo(!ativo);
    } catch (error) {
      setMensagem(error instanceof Error ? error.message : 'Não foi possível alterar os avisos.');
    } finally {
      setAlterando(false);
    }
  }

  return (
    <section id="notificacoes" className={className} aria-labelledby="titulo-notificacoes">
      <h2 id="titulo-notificacoes">Notificações</h2>
      <p>Receba até um aviso de foco por dia, lembretes 10 minutos antes de cada sessão e convites diários quando disponíveis.</p>
      {disponivel === false && <p>No iPhone ou iPad, adicione o Caipo à Tela de Início e abra o app para ativar os avisos.</p>}
      <button
        className={`${controles.botao} ${controles.secundario}`}
        type="button"
        disabled={disponivel !== true || alterando}
        onClick={() => void alterar()}
      >
        {ativo ? 'Desativar neste dispositivo' : 'Ativar neste dispositivo'}
      </button>
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}
