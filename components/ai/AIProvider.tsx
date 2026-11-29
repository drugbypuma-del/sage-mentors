"use client";

import { createContext, useCallback, useContext, useState } from "react";
import type { ChannelId } from "@/lib/channels";
import { AIDrawer, type AITab } from "./AIDrawer";

export interface AIPreset {
  tab?: AITab;
  channel?: ChannelId;
  text?: string;
}

const AIContext = createContext<{ open: (preset?: AIPreset) => void }>({ open: () => {} });

export const useAI = () => useContext(AIContext);

export function AIProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ isOpen: boolean; preset: AIPreset; key: number }>({
    isOpen: false,
    preset: {},
    key: 0,
  });

  // A new preset resets the drawer. Opening with no preset keeps your last work.
  const open = useCallback((preset: AIPreset = {}) => {
    const hasPreset = Object.keys(preset).length > 0;
    setState((s) => ({ isOpen: true, preset: hasPreset ? preset : s.preset, key: hasPreset ? s.key + 1 : s.key }));
  }, []);

  const close = useCallback(() => setState((s) => ({ ...s, isOpen: false })), []);

  return (
    <AIContext.Provider value={{ open }}>
      {children}
      <AIDrawer key={state.key} isOpen={state.isOpen} preset={state.preset} onClose={close} />
    </AIContext.Provider>
  );
}
