'use client';

import { useEffect, useRef, useTransition, type MouseEvent } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { usePomodoroFocus } from '@/contexts/PomodoroFocusContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import { useNavigationMenu } from '@/contexts/NavigationMenuContext';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import { prepararPomodoro } from '@/components/pomodoro/PomodoroRuntime';

const sections = [
  { href: '/dashboard', label: 'Início', icon: 'home' },
  { href: '/cronograma', label: 'Cronograma', icon: 'calendar' },
  { href: '/pomodoro', label: 'Pomodoro', icon: 'timer' },
  { href: '/flashcards', label: 'Flashcards', icon: 'cards' },
  { href: '/frequencia', label: 'Frequência', icon: 'chart' },
  { href: '/configuracoes', label: 'Configurações', icon: 'settings' },
] as const;

const logoParts = [
  ['word', 103.928, 40.4183],
  ['cap', 54.3869, 28.3546],
  ['detail-1', 4.13125, 10.9243],
  ['detail-2', 7.01611, 14.0215],
  ['detail-3', 2.38411, 2.28682],
] as const;

function Logo() {
  return (
    <span className="study-logo" role="img" aria-label="Caipo">
      {logoParts.map(([part, width, height]) => (
        <Image key={part} className={`study-logo-${part}`} src={`/design-caipo/logo-${part}.svg`} alt="" width={width} height={height} />
      ))}
    </span>
  );
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <Image src={`/design-caipo/${name}.svg`} alt="" width={size} height={size} />;
}

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { usuario, logout } = useAuth();
  const { notificarSucesso, notificarErro } = useNotificacao();
  const { requestNavigation } = usePomodoroFocus();
  const { menuAberto, setMenuAberto } = useNavigationMenu();
  const { theme, toggleTheme } = useCaipoTheme();
  const [navegando, iniciarNavegacao] = useTransition();
  const menu = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const current = sections.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));

  useEffect(() => {
    const dialog = menu.current;
    const phone = window.matchMedia('(width < 768px)');
    if (menuAberto && phone.matches && !dialog?.open) dialog?.showModal();
    if (!menuAberto && dialog?.open) dialog.close();

    const onViewportChange = () => {
      if (!phone.matches) setMenuAberto(false);
    };
    phone.addEventListener('change', onViewportChange);
    return () => phone.removeEventListener('change', onViewportChange);
  }, [menuAberto, setMenuAberto]);

  if (!current) return null;

  const nome = usuario?.nome?.trim() || 'Minha conta';
  const partes = nome.split(/\s+/);
  const iniciais = partes.length === 1 ? partes[0].slice(0, 2) : partes[0][0] + partes.at(-1)?.[0];

  const closeMenu = () => {
    menu.current?.close();
    setMenuAberto(false);
    menuButton.current?.focus();
  };

  const navigate = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (menuAberto) closeMenu();
    if (pathname !== href) requestNavigation(() => {
      iniciarNavegacao(() => router.push(href));
    });
  };

  const handleLogout = () => {
    if (menuAberto) closeMenu();
    requestNavigation(() => {
      void logout().then(() => {
        notificarSucesso('Você saiu da conta com sucesso!');
        router.push('/login');
      }).catch(() => notificarErro('Não foi possível sair da conta. Tente novamente.'));
    });
  };

  const navigation = (
    <nav className="study-nav" aria-label="Área de estudos">
      {sections.map(section => (
        <Link
          key={section.href}
          href={section.href}
          aria-current={current === section ? 'page' : undefined}
          onClick={event => navigate(event, section.href)}
          onMouseEnter={section.href === '/pomodoro' ? prepararPomodoro : undefined}
          onFocus={section.href === '/pomodoro' ? prepararPomodoro : undefined}
          onPointerDown={section.href === '/pomodoro' ? prepararPomodoro : undefined}
        >
          <Icon name={section.icon} />
          <span>{section.label}</span>
        </Link>
      ))}
    </nav>
  );

  const account = (
    <div className="study-account">
      <Link className="study-account-link" href="/configuracoes" onClick={event => navigate(event, '/configuracoes')}>
        <span className="study-avatar" aria-hidden="true">{iniciais.toLocaleUpperCase('pt-BR')}</span>
        <span className="study-account-copy">
          <strong title={nome}>{nome}</strong>
          <small>Minha conta</small>
        </span>
        <span className="study-account-chevron"><Icon name="account-chevron" size={14} /></span>
      </Link>
      <button type="button" className="study-logout" onClick={handleLogout}>
        <Icon name="logout" size={16} /> Sair
      </button>
    </div>
  );

  return (
    <div className="study-chrome">
      {navegando && <div className="study-navigation-progress" role="status"><span className="sr-only">Abrindo página</span></div>}
      <aside className="study-sidebar">
        <Link href="/dashboard" className="study-sidebar-brand" onClick={event => navigate(event, '/dashboard')}><Logo /></Link>
        {navigation}
        {account}
      </aside>

      <header className="study-desktop-header">
        <button type="button" className="study-theme" aria-pressed={theme === 'dark'} aria-label="Modo escuro" onClick={toggleTheme}>
          <Image src="/design-caipo/appearance-light.svg" className="study-theme-light" alt="" width={76} height={40} />
          <Image src="/design-caipo/appearance-dark.svg" className="study-theme-dark" alt="" width={76} height={40} />
        </button>
      </header>

      <header className="study-mobile-header">
        <Link href="/dashboard" onClick={event => navigate(event, '/dashboard')}><Logo /></Link>
        <button
          ref={menuButton}
          type="button"
          className="study-menu-toggle"
          aria-label="Abrir menu"
          aria-expanded={menuAberto}
          aria-controls="site-navigation"
          onClick={() => setMenuAberto(true)}
        >
          <Icon name="menu" size={22} />
        </button>
      </header>

      <dialog
        ref={menu}
        id="site-navigation"
        className="study-mobile-menu"
        aria-labelledby="study-menu-title"
        onCancel={event => { event.preventDefault(); closeMenu(); }}
        onClose={() => setMenuAberto(false)}
        onClick={event => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
            closeMenu();
          }
        }}
      >
        <div className="study-menu-heading">
          <h2 id="study-menu-title">Menu</h2>
          <button type="button" aria-label="Fechar menu" onClick={closeMenu}><Icon name="close" /></button>
        </div>
        {navigation}
        {account}
      </dialog>
    </div>
  );
}
