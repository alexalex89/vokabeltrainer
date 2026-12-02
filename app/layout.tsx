import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { DesignProvider } from "@/components/design/design-provider";
import { NavLinks } from "@/components/nav-links";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { canManageRequest } from "@/lib/auth";
import { DESIGN_COOKIE, SOUND_COOKIE, THEME_COLORS, parseDesign, parseSound } from "@/lib/design";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vokabeltrainer", template: "%s – Vokabeltrainer" },
  description: "Vokabeltrainer für Latein, Englisch und Französisch",
  // Kein `manifest` hier: Next setzt am erzeugten Link crossorigin="use-credentials" nur auf Vercel-Previews.
  // Hinter dem Login-Proxy braucht der Manifest-Abruf das Cookie, daher der eigene Link im <head>.
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Vokabeln", statusBarStyle: "default" },
};

/** Design aus dem Cookie (ALE-89); serverseitig, damit beim Laden nichts umspringt. */
async function designFromCookies() {
  const jar = await cookies();
  return { design: parseDesign(jar.get(DESIGN_COOKIE)?.value), sound: parseSound(jar.get(SOUND_COOKIE)?.value) };
}

export async function generateViewport(): Promise<Viewport> {
  const { design } = await designFromCookies();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    // Statusleiste in der Farbe des Seitenhintergrunds des gewählten Designs
    themeColor: THEME_COLORS[design],
    // Android Chrome verkleinert das Layout bei offener Tastatur, statt sie über den Inhalt zu legen
    interactiveWidget: "resizes-content",
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const canManage = await canManageRequest();
  const { design, sound } = await designFromCookies();
  return (
    <html lang="de" data-design={design}>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className="min-h-dvh antialiased">
        <DesignProvider initialDesign={design} initialSound={sound}>
          <header className="border-b pt-[env(safe-area-inset-top)] bunt:bg-card">
            <NavLinks canManage={canManage} />
          </header>
          <main className="mx-auto max-w-3xl pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pt-6">
            {children}
          </main>
        </DesignProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
