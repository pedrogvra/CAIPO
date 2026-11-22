'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

const NavigationMenuContext = createContext<{ menuAberto: boolean; setMenuAberto: React.Dispatch<React.SetStateAction<boolean>> } | null>(null);

export function NavigationMenuProvider({ children }: { children: ReactNode }) {
  const [menuAberto, setMenuAberto] = useState(false);
  return <NavigationMenuContext.Provider value={{ menuAberto, setMenuAberto }}>{children}</NavigationMenuContext.Provider>;
}

export function useNavigationMenu() {
  const value = useContext(NavigationMenuContext);
  if (!value) throw new Error('Navigation menu provider missing.');
  return value;
}
