"use client";

import { Button } from "@/components/ui/button";
import { ReloadableError } from "@/lib/client";

const RELOAD_LABELS = { session: "Neu anmelden", offline: "Erneut laden" } as const;

/** Fehlermeldung; bei abgelaufener Anmeldung oder fehlender Verbindung mit Knopf zum Neuladen (führt ggf. zum Login). */
export function ErrorMessage({ error, children }: { error: Error; children?: React.ReactNode }) {
  const reloadable = error instanceof ReloadableError;
  return (
    <div className="space-y-2" role="alert">
      <p className="text-destructive">{error.message}</p>
      {(reloadable || children) && (
        <div className="flex flex-wrap gap-2">
          {/* type="button": die Meldung steht auch in Formularen und darf nichts abschicken */}
          {reloadable && (
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => window.location.reload()}>
              {RELOAD_LABELS[error.kind]}
            </Button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
