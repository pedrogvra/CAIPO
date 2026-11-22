'use client';

import Image from 'next/image';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import './auth.css';

export default function AccessThemeButton() {
  const { theme, toggleTheme } = useCaipoTheme();
  const dark = theme === 'dark';

  return (
    <button
      className="auth-theme-button"
      type="button"
      aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
      onClick={toggleTheme}
    >
      <span key={theme} className="caipo-theme-art" aria-hidden="true">
        <Image className="auth-theme-desktop" src={`/auth/appearance-desktop-${theme}.svg`} alt="" width={76} height={40} />
        <Image className="auth-theme-mobile" src={`/auth/appearance-mobile-${theme}.svg`} alt="" width={44} height={44} />
      </span>
    </button>
  );
}
