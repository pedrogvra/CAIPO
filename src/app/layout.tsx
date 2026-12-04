import type { Metadata, Viewport } from 'next';
import './globals.css';
import './study-shell.css';
import './feedback-visual.css';
import { AuthProvider } from '@/contexts/AuthContext';
import { PomodoroFocusProvider } from '@/contexts/PomodoroFocusContext';
import { NotificacaoProvider } from '@/contexts/NotificacaoContext';
import Sidebar from '@/components/layout/Sidebar';
import { NavigationMenuProvider } from '@/contexts/NavigationMenuContext';
import PomodoroRuntime from '@/components/pomodoro/PomodoroRuntime';
import { AcompanhamentoCaipoProvider } from '@/components/caipo/AcompanhamentoCaipo';
import { TutorialCaipoProvider } from '@/components/tutorial/TutorialCaipoProvider';

export const metadata: Metadata = {
  title: 'CAIPO – Plataforma Inteligente de Estudos',
  description: 'Caipo: Seu amigo nas horas de estudo!',
  icons: {
    icon: [
      { url: '/auth/mascot.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

const initializeCaipoTheme = `try { document.documentElement.dataset.theme = localStorage.getItem('caipo-theme') === 'dark' ? 'dark' : 'light'; } catch { document.documentElement.dataset.theme = 'light'; }`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initializeCaipoTheme }} /></head>
      <body>
        <NotificacaoProvider>
          <AuthProvider>
            <PomodoroFocusProvider>
              <NavigationMenuProvider>
                <AcompanhamentoCaipoProvider>
                  <TutorialCaipoProvider>
                    <Sidebar />
                    <main className="app-main flex min-h-screen h-full w-full flex-1 flex-col overflow-x-hidden overflow-y-auto">
                      <PomodoroRuntime />
                      {children}
                    </main>
                  </TutorialCaipoProvider>
                </AcompanhamentoCaipoProvider>
              </NavigationMenuProvider>
            </PomodoroFocusProvider>
          </AuthProvider>
        </NotificacaoProvider>
      </body>
    </html>
  );
}
