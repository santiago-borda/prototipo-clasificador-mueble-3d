"use client";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): los cortes en el orden propuesto, con un check cada uno. Es la vía
// garantizada (toque de 44 px y teclado) cuando en el dibujo los cortes quedan muy juntos. Un check no se da por
// hecho hasta que la API responde: mientras tanto dice «Guardando…»; si falla, «No se guardó» y «Reintentar».

import type { CortePlaca } from "@/lib/cortes/tipos";
import { horaCorta, textoCorte, type EstadoPlacaApi, type PlacaApiOk, type VistaPlaca } from "@/lib/cortes/vista";

export interface FalloCorte {
  /** Lo que no se guardó (Reintentar manda lo mismo). */
  accion: "marcar" | "desmarcar";
  texto: string;
}

export function ListaCortes({
  placa,
  vista,
  estado,
  pendientes,
  fallos,
  oscuro,
  onAlternar,
  onReintentar,
}: {
  placa: PlacaApiOk;
  vista: VistaPlaca;
  estado: EstadoPlacaApi | null;
  pendientes: ReadonlySet<string>;
  fallos: ReadonlyMap<string, FalloCorte>;
  oscuro: boolean;
  onAlternar: (corteId: string) => void;
  onReintentar: (corteId: string) => void;
}) {
  const porId = new Map<string, CortePlaca>((placa.cortes ?? []).map((c) => [c.corteId, c]));
  const marcas = new Map((estado?.hechos ?? []).map((h) => [h.corteId, h]));
  return (
    <ol className={`divide-y ${oscuro ? "divide-slate-700" : "divide-slate-200"}`}>
      {placa.orden.map((id) => {
        const corte = porId.get(id);
        if (!corte) return null;
        const hecho = vista.hechos.has(id);
        const siguiente = vista.siguiente === id;
        const pendiente = pendientes.has(id);
        const fallo = fallos.get(id);
        const marca = marcas.get(id);
        return (
          <li key={id} data-item={id} className={`py-1 pr-1 ${siguiente ? "border-l-4 border-orange-500 pl-2" : "pl-3"}`}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                data-corte={id}
                className="h-6 w-6 shrink-0 cursor-pointer accent-orange-600"
                checked={hecho}
                disabled={pendiente}
                onChange={() => onAlternar(id)}
              />
              <span className={hecho ? "opacity-60" : "font-medium"}>{textoCorte(corte, vista.numero.get(id) ?? 0, vista.deBorde.has(id))}</span>
            </label>
            <div className="pl-9 text-xs">
              {siguiente && !pendiente && <p className="font-semibold text-orange-600">Siguiente</p>}
              {marca && hecho && (
                <p className="opacity-70">
                  {marca.usuario} · {horaCorta(marca.en)}
                </p>
              )}
              {pendiente && <p className="font-semibold">Guardando…</p>}
              {fallo && !pendiente && (
                <p role="alert" className={`flex flex-wrap items-center gap-x-3 font-semibold ${oscuro ? "text-red-300" : "text-red-700"}`}>
                  <span>No se guardó: {fallo.texto}</span>
                  <button
                    type="button"
                    onClick={() => onReintentar(id)}
                    className={`min-h-11 min-w-11 rounded px-4 ring-2 ${oscuro ? "ring-red-300" : "ring-red-600"}`}
                  >
                    Reintentar
                  </button>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
