"use client";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): la placa dibujada con los números de la API, nunca con el SVG crudo
// (R4-46). Un solo manejador de toque en el <svg> decide con `objetivoDelToque` (A-25): un corte se marca o se
// desmarca; una pieza abre la mini-ficha. Colores sin azul (R4-45): el azul en la app es canto.

import type { CortePlaca } from "@/lib/cortes/tipos";
import { ariaPieza, objetivoDelToque, rotulosPieza, type LineaRotulo, type PiezaApi, type PlacaApiOk, type VistaPlaca } from "@/lib/cortes/vista";

/** Separación entre las dos líneas del rótulo, como fracción de la más chica. */
const INTERLINEA = 0.25;

function Rotulo({ pieza, lineas, className, pantalla }: { pieza: PiezaApi; lineas: LineaRotulo[]; className: string; pantalla: string }) {
  if (lineas.length === 0) return null;
  const cx = pieza.x + pieza.ancho / 2;
  const cy = pieza.y + pieza.alto / 2;
  const hueco = lineas.length === 2 ? INTERLINEA * Math.min(lineas[0].fuenteMm, lineas[1].fuenteMm) : 0;
  const total = lineas.reduce((s, l) => s + l.fuenteMm, 0) + hueco;
  // Una línea, al centro; dos, la primera pegada arriba del bloque y la segunda abajo.
  const centros = lineas.length === 1 ? [cy] : [cy - total / 2 + lineas[0].fuenteMm / 2, cy + total / 2 - lineas[1].fuenteMm / 2];
  return (
    <g className={className} data-rotulo={pantalla}>
      {lineas.map((l, i) => {
        const y = centros[i];
        return (
          <text
            key={i}
            x={cx}
            y={y}
            fontSize={l.fuenteMm}
            textAnchor="middle"
            dominantBaseline="central"
            className={i === 0 ? "fill-slate-800 font-semibold" : "fill-slate-600"}
          >
            {l.texto}
          </text>
        );
      })}
    </g>
  );
}

function claseCorte(hecho: boolean, siguiente: boolean, pendiente: boolean): string {
  // Hecho: slate-500 punteado, no el slate-300 del §6.5, que sobre el borde de las piezas no se veía (U-pantalla, §14).
  const estado = hecho ? "stroke-slate-500" : siguiente ? "stroke-orange-500" : "stroke-slate-700";
  return pendiente ? `${estado} animate-pulse` : estado;
}

export function PlacaDibujo({
  placa,
  vista,
  pendientes,
  piezaElegida,
  onCorte,
  onPieza,
}: {
  placa: PlacaApiOk;
  vista: VistaPlaca;
  /** corteId con un pedido en curso. */
  pendientes: ReadonlySet<string>;
  piezaElegida: number | null;
  onCorte: (corteId: string) => void;
  onPieza: (indice: number) => void;
}) {
  const { anchoMm: W, altoMm: H, piezas } = placa;
  const cortes: CortePlaca[] = placa.cortes ?? [];
  const material = placa.material ?? "material sin identificar";
  const tilde = (p: PiezaApi) => Math.min(0.35 * Math.min(p.ancho, p.alto), 0.04 * W);

  const alTocar = (e: React.MouseEvent<SVGSVGElement>) => {
    const caja = e.currentTarget.getBoundingClientRect();
    if (caja.width === 0) return;
    // El <svg> mantiene la proporción de la placa (ancho completo, alto automático): la misma escala en x y en y.
    const pxPorMm = caja.width / W;
    const punto = { x: (e.clientX - caja.left) / pxPorMm, y: (e.clientY - caja.top) / pxPorMm };
    const objetivo = objetivoDelToque(punto, piezas, cortes, pxPorMm);
    if (objetivo?.tipo === "corte") onCorte(objetivo.corteId);
    else if (objetivo?.tipo === "pieza") onPieza(objetivo.indice);
  };

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full touch-manipulation select-none"
      role="group"
      aria-label={`Placa de ${material}: ${piezas.length} ${piezas.length === 1 ? "pieza" : "piezas"}, ${cortes.length} ${cortes.length === 1 ? "corte" : "cortes"}`}
      onClick={alTocar}
    >
      <rect x={0} y={0} width={W} height={H} className="fill-white stroke-slate-300" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {piezas.map((p) => {
        const cortada = vista.cortadas.has(p.indice);
        return (
          <g
            key={p.indice}
            data-pieza={p.indice}
            role="button"
            tabIndex={0}
            aria-label={ariaPieza(p, cortada)}
            // Enter y Espacio abren la mini-ficha (§6.5); el toque lo decide el <svg>.
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              onPieza(p.indice);
            }}
            className={`cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-orange-500 ${cortada ? "opacity-40" : ""}`}
          >
            <rect
              x={p.x}
              y={p.y}
              width={p.ancho}
              height={p.alto}
              className={piezaElegida === p.indice ? "fill-slate-200 stroke-slate-900" : "fill-slate-100 stroke-slate-400"}
              strokeWidth={piezaElegida === p.indice ? 3 : 1}
              vectorEffect="non-scaling-stroke"
            />
            <Rotulo pieza={p} lineas={rotulosPieza(p, W, "ancho")} className="hidden sm:inline" pantalla="ancho" />
            <Rotulo pieza={p} lineas={rotulosPieza(p, W, "angosto")} className="sm:hidden" pantalla="angosto" />
          </g>
        );
      })}
      {/* La tilde va fuera del grupo atenuado, para que se lea. */}
      {piezas
        .filter((p) => vista.cortadas.has(p.indice))
        .map((p) => (
          <text
            key={`tilde-${p.indice}`}
            data-tilde={p.indice}
            x={p.x + p.ancho - tilde(p) * 0.7}
            y={p.y + tilde(p) * 0.7}
            fontSize={tilde(p)}
            textAnchor="middle"
            dominantBaseline="central"
            className="pointer-events-none fill-slate-600 font-bold"
          >
            ✓
          </text>
        ))}
      {cortes.map((c) => {
        const hecho = vista.hechos.has(c.corteId);
        const siguiente = vista.siguiente === c.corteId;
        return (
          <line
            key={c.corteId}
            data-corte={c.corteId}
            x1={c.x1}
            y1={c.y1}
            x2={c.x2}
            y2={c.y2}
            className={claseCorte(hecho, siguiente, pendientes.has(c.corteId))}
            strokeWidth={siguiente ? 5 : hecho ? 2 : 2.5}
            strokeDasharray={hecho ? `${W * 0.012} ${W * 0.008}` : undefined}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}
