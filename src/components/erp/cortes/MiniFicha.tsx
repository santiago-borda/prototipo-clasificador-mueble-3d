"use client";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): la pieza tocada en el dibujo. «Ver ficha» va a la ficha del visor
// del ERP (D-07): /p/<qrId> no carga dentro del iframe. Va en el flujo de la página y no flotando: dentro del
// iframe, que crece con `ucp:alto`, algo fijo al pie quedaría al pie de todo el contenido (precisión de R4-F, §14).

import Link from "next/link";
import { formatoMm, nombreVisible, resumenDePieza, textoCortesDePieza, textoRefilado, type PiezaApi, type PlacaApiOk, type VistaPlaca } from "@/lib/cortes/vista";

export function MiniFicha({
  proyectoUuid,
  placa,
  pieza,
  vista,
  oscuro,
  onCerrar,
}: {
  proyectoUuid: string;
  placa: PlacaApiOk;
  pieza: PiezaApi;
  vista: VistaPlaca;
  oscuro: boolean;
  onCerrar: () => void;
}) {
  const resumen = resumenDePieza(pieza, vista);
  const refilado = textoRefilado(resumen);
  const iguales = pieza.codigo === null ? 1 : placa.piezas.filter((p) => p.codigo === pieza.codigo).length;
  const finales = pieza.finalesMm;
  return (
    <section
      data-mini-ficha
      aria-label={`Pieza ${pieza.codigo ?? pieza.letra ?? ""}`}
      className={`rounded-xl p-4 shadow-lg ring-2 ${oscuro ? "bg-slate-900 ring-slate-600" : "bg-white ring-slate-300"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-all font-mono text-xs opacity-70">{pieza.codigo ?? (pieza.letra ? `Letra ${pieza.letra}` : "Sin código")}</p>
          <h3 className="text-base font-semibold">{nombreVisible(pieza)}</h3>
        </div>
        <button type="button" onClick={onCerrar} className={`min-h-11 shrink-0 rounded px-3 text-sm ring-1 ${oscuro ? "ring-slate-600" : "ring-slate-300"}`}>
          Cerrar
        </button>
      </div>
      <ul className="mt-2 space-y-1">
        {finales && (
          <li className="text-base font-semibold">
            {formatoMm(finales[0])} × {formatoMm(finales[1])} × {formatoMm(finales[2])} mm
          </li>
        )}
        <li>
          En la placa: {formatoMm(pieza.ancho)} × {formatoMm(pieza.alto)} mm
        </li>
        <li>{placa.material ?? "Material sin identificar"}</li>
        <li>Piezas de este código en esta placa: {iguales}</li>
        <li className="font-semibold">{textoCortesDePieza(resumen)}</li>
        {refilado && <li>{refilado}</li>}
      </ul>
      {pieza.qrId ? (
        <Link
          href={`/erp/proyectos/${encodeURIComponent(proyectoUuid)}/visor/${encodeURIComponent(pieza.qrId)}`}
          className="mt-3 inline-flex min-h-11 items-center rounded bg-orange-500 px-4 font-medium text-white hover:bg-orange-600"
        >
          Ver ficha
        </Link>
      ) : (
        <p className="mt-3 opacity-80">Esta pieza no tiene código: no hay ficha</p>
      )}
    </section>
  );
}
