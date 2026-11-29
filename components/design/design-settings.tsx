"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DESIGNS, DESIGN_LABELS } from "@/lib/design";
import { useDesign } from "./design-provider";

/** Auswahl „Design: Klassisch / Bunt“ und im Design „Bunt“ der Ton-Schalter (ALE-89). */
export function DesignSettings() {
  const { design, sound, setDesign, setSound } = useDesign();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Darstellung</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2" role="radiogroup" aria-label="Design">
          {DESIGNS.map((d) => (
            <Button
              key={d}
              type="button"
              role="radio"
              aria-checked={design === d}
              variant={design === d ? "default" : "outline"}
              className="h-11 flex-1 md:h-9 sm:flex-none"
              onClick={() => design !== d && setDesign(d)}
            >
              {DESIGN_LABELS[d]}
            </Button>
          ))}
        </div>
        {design === "bunt" && (
          <Button type="button" variant="outline" className="h-11 w-full justify-between md:h-9 sm:w-auto" aria-pressed={sound} onClick={() => setSound(!sound)}>
            Ton bei richtiger Antwort
            <span aria-hidden className="text-muted-foreground">
              {sound ? "an" : "aus"}
            </span>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
