"use client";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): el registro de la placa (lo más nuevo primero, hasta 200, como lo
// sirve la API). Plegado por defecto: en el taller importa la lista de cortes, no el historial.

import { textoRegistro, type EventoApi } from "@/lib/cortes/vista";

export function RegistroCortes({ registro, orden }: { registro: readonly EventoApi[]; orden: readonly string[] }) {
  return (
    <details data-registro className="mt-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Registro ({registro.length})</summary>
      {registro.length === 0 ? (
        <p className="text-xs opacity-70">Todavía no se marcó ningún corte en esta placa.</p>
      ) : (
        <ol className="space-y-1 text-xs opacity-80">
          {registro.map((e) => (
            <li key={e.seq}>{textoRegistro(e, orden)}</li>
          ))}
        </ol>
      )}
    </details>
  );
}
