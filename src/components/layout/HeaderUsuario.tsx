'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import userIcon from '../../../assets/icons/do-utilizador.svg';
import settingsIcon from '../../../assets/icons/definicoes.svg';
import { usePomodoroFocus } from '@/contexts/PomodoroFocusContext';

export default function HeaderUsuario({ variant = 'default' }: { variant?: 'default' | 'dashboard' }) {
  const isDashboard = variant === 'dashboard';
  const router = useRouter();
  const { usuario } = useAuth();
  const { requestNavigation } = usePomodoroFocus();

  const nomePartes = usuario?.nome?.trim().split(/\s+/).filter(Boolean) || [];
  const primeiroNome = nomePartes[0] || 'Usuário';
  const segundoNome = nomePartes[1] || '';
  const limitarNome = (nome: string) => nome.length > 12 ? `${nome.slice(0, 11)}…` : nome;

  return (
    <div className={isDashboard ? 'home-user-header' : undefined} style={{
      background: isDashboard ? 'rgba(112,130,165,0.28)' : 'white',
      boxShadow: isDashboard ? 'none' : '6px 6px 10.6px rgba(0, 0, 0, 0.25)',
      borderRadius: isDashboard ? 16 : 20,
      padding: '10px 4px',
      display: 'flex',
      gap: 8,
      alignItems: 'center',
      minWidth: isDashboard ? 233.109 : 222,
    }}>
      {/* User icon */}
      <div style={{ width: 38, height: 38, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Image src={isDashboard ? '/dashboard/user.svg' : userIcon} alt="Usuário" width={isDashboard ? 28 : 32} height={isDashboard ? 28 : 32} style={{ filter: isDashboard ? undefined : 'brightness(0) saturate(100%) invert(24%) sepia(42%) saturate(1491%) hue-rotate(181deg) brightness(93%) contrast(94%)' }} />
      </div>

      {/* Name */}
      <div style={{ width: 128, minWidth: 0, overflow: 'hidden', color: '#1E55A8', fontSize: 16, fontFamily: 'Poppins', fontWeight: 600, lineHeight: '18px' }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{limitarNome(primeiroNome)}</div>
        {segundoNome && (
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {limitarNome(segundoNome)}
          </div>
        )}
      </div>

      {/* Settings icon */}
      <button
        type="button"
        aria-label="Configurações"
        onClick={() => requestNavigation(() => router.push('/configuracoes'))}
        style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', border: 0, background: 'transparent', padding: 0, minWidth: 27, minHeight: 38 }}
      >
        <Image src={isDashboard ? '/dashboard/settings.svg' : settingsIcon} alt="Configurações" width={isDashboard ? 27 : 28} height={28} style={{ filter: isDashboard ? undefined : 'brightness(0) saturate(100%) invert(24%) sepia(42%) saturate(1491%) hue-rotate(181deg) brightness(93%) contrast(94%)' }} />
      </button>
    </div>
  );
}
