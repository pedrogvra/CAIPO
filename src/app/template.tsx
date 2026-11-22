'use client';

import { usePathname } from 'next/navigation';

export default function Template({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  if (pathname === '/pomodoro') return null;

  return (
    <div className="app-route app-route-enter">
      {children}
    </div>
  );
}
