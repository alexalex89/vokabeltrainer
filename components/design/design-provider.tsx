"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, jsonInit } from "@/lib/client";
import { DESIGN_COOKIE, SOUND_COOKIE, THEME_COLORS, cookieString, type Design } from "@/lib/design";

interface DesignState {
  design: Design;
  sound: boolean;
  setDesign: (design: Design) => void;
  setSound: (on: boolean) => void;
}

// Ohne Provider (z. B. in Komponententests): klassisches Design, Setter tun nichts
const DesignContext = createContext<DesignState>({ design: "klassisch", sound: true, setDesign: () => {}, setSound: () => {} });

/**
 * Speichert über /api/design, damit der Server das Cookie setzt (Safari/iOS kürzt Skript-Cookies auf 7 Tage).
 * Scheitert das (z. B. Anmeldung abgelaufen), bleibt die Wahl wenigstens als Skript-Cookie erhalten.
 */
async function save(change: { design: Design } | { sound: boolean }, cookieName: string, cookieValue: string) {
  try {
    await api("/api/design", jsonInit("PUT", change));
  } catch {
    document.cookie = cookieString(cookieName, cookieValue, location.protocol === "https:");
  }
}

/**
 * Hält Design und Ton-Wahl (ALE-89). Startwerte kommen aus dem Cookie über das Root-Layout.
 * Nur hier wird `useRouter` aufgerufen – er wirft ohne App Router.
 */
export function DesignProvider({ initialDesign, initialSound, children }: { initialDesign: Design; initialSound: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [design, setDesignState] = useState(initialDesign);
  const [sound, setSoundState] = useState(initialSound);

  const setDesign = useCallback(
    (next: Design) => {
      // sofort umschalten, ohne auf den Server zu warten
      document.documentElement.dataset.design = next;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[next]);
      setDesignState(next);
      // erst nach dem Speichern den Server-Stand (Layout, theme-color) nachziehen und den Router-Cache leeren
      void save({ design: next }, DESIGN_COOKIE, next).then(() => router.refresh());
    },
    [router],
  );

  const setSound = useCallback((on: boolean) => {
    setSoundState(on);
    void save({ sound: on }, SOUND_COOKIE, on ? "on" : "off");
  }, []);

  const value = useMemo(() => ({ design, sound, setDesign, setSound }), [design, sound, setDesign, setSound]);
  return <DesignContext.Provider value={value}>{children}</DesignContext.Provider>;
}

export function useDesign(): DesignState {
  return useContext(DesignContext);
}
