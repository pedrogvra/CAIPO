'use client';

import Image from 'next/image';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import './auth.css';

export default function AccessThemeButton() {
  const { theme, toggleTheme } = useCaipoTheme();

  return (
    <button
      className="auth-theme-button"
      type="button"
      aria-label="Alternar tema"
      onClick={toggleTheme}
    >
      <span key={theme} className="caipo-theme-art" aria-hidden="true">
        <Image className="auth-theme-desktop auth-theme-light" src="/auth/appearance-desktop-light.svg" alt="" width={76} height={40} />
        <Image className="auth-theme-desktop auth-theme-dark" src="/auth/appearance-desktop-dark.svg" alt="" width={76} height={40} />
        <Image className="auth-theme-mobile auth-theme-light" src="/auth/appearance-mobile-light.svg" alt="" width={44} height={44} />
        <Image className="auth-theme-mobile auth-theme-dark" src="/auth/appearance-mobile-dark.svg" alt="" width={44} height={44} />
      </span>
    </button>
  );
}
