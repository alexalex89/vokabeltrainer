import type { Metadata, Viewport } from "next";
import { NavLinks } from "@/components/nav-links";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { canManageRequest } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vokabeltrainer", template: "%s – Vokabeltrainer" },
  description: "Vokabeltrainer für Latein und Englisch",
  // Kein `manifest` hier: Next setzt am erzeugten Link crossorigin="use-credentials" nur auf Vercel-Previews.
  // Hinter dem Login-Proxy braucht der Manifest-Abruf das Cookie, daher der eigene Link im <head>.
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Vokabeln", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
  // Android Chrome verkleinert das Layout bei offener Tastatur, statt sie über den Inhalt zu legen
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const canManage = await canManageRequest();
  return (
    <html lang="de">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className="min-h-dvh antialiased">
        <header className="border-b pt-[env(safe-area-inset-top)]">
          <NavLinks canManage={canManage} />
        </header>
        <main className="mx-auto max-w-3xl pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pt-6">
          {children}
        </main>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
