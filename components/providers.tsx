"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MemberName } from "@/lib/team";
import { AIProvider } from "@/components/ai/AIProvider";

export interface Me {
  id: string;
  email: string;
  name: MemberName;
  isChief: boolean;
}

const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside <Providers>");
  return me;
}

const FocusContext = createContext<{ focus: boolean; toggle: () => void }>({ focus: false, toggle: () => {} });

export const useFocusMode = () => useContext(FocusContext);

export function Providers({ me, children }: { me: Me; children: React.ReactNode }) {
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    setFocus(document.documentElement.dataset.focus === "on");
  }, []);

  const toggle = useCallback(() => {
    const next = !focus;
    document.documentElement.dataset.focus = next ? "on" : "off";
    try {
      localStorage.setItem("sm-focus", next ? "on" : "off");
    } catch {
      // Storage blocked: the toggle still works for this visit.
    }
    setFocus(next);
  }, [focus]);

  return (
    <MeContext.Provider value={me}>
      <FocusContext.Provider value={{ focus, toggle }}>
        <AIProvider>{children}</AIProvider>
      </FocusContext.Provider>
    </MeContext.Provider>
  );
}
