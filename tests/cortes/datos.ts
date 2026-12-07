// Datos de R4-B (docs/spec-r4-seccion-de-cortes.md), escritos a mano como objetos: no pasan por el parser.
// PLACA_1 y PLACA_2 son las tablas del §9 (FIXTURE SINTÉTICO — NO ES DATO REAL). GABINETE son los 10 cortes del
// gabinete de prueba del equipo (§5.3), con las coordenadas y el sentido de cada <line> de su SVG.

import type { CortePlaca, PiezaPlaca } from "@/lib/cortes/tipos";

export function corte(corteId: string, [x1, y1, x2, y2]: [number, number, number, number], nivel: number | null): CortePlaca {
  const eje = y1 === y2 ? "horizontal" : x1 === x2 ? "vertical" : "oblicua";
  return { corteId, x1, y1, x2, y2, largoMm: Math.hypot(x2 - x1, y2 - y1), eje, nivel };
}

const pieza = (indice: number, letra: string, x: number, y: number, ancho: number, alto: number): PiezaPlaca => ({
  indice,
  letra,
  x,
  y,
  ancho,
  alto,
});

/** Los nombres de la tabla del §9 → corteId. */
export const P1 = {
  V1: "v:982.0:0.0-1200.0",
  H1: "h:552.0:0.0-982.0",
  H2: "h:856.0:0.0-982.0",
  H3: "h:402.0:982.0-2000.0",
  V2: "v:602.0:552.0-856.0",
  V3: "v:906.0:552.0-856.0",
  V4: "v:1486.0:0.0-402.0",
} as const;

export const PLACA_1 = {
  anchoMm: 2000,
  altoMm: 1200,
  cortes: [
    corte(P1.V1, [982, 0, 982, 1200], 1),
    corte(P1.H1, [0, 552, 982, 552], 2),
    corte(P1.H2, [0, 856, 982, 856], 2),
    corte(P1.H3, [982, 402, 2000, 402], 2),
    corte(P1.V2, [602, 552, 602, 856], 3),
    corte(P1.V3, [906, 552, 906, 856], 3),
    corte(P1.V4, [1486, 0, 1486, 402], 3),
  ],
  /** A, B, C, D. */
  piezas: [
    pieza(0, "A", 0, 0, 980, 550),
    pieza(1, "B", 0, 554, 600, 300),
    pieza(2, "C", 604, 554, 300, 300),
    pieza(3, "D", 984, 0, 500, 400),
  ],
};

export const P2 = {
  H1: "h:38.0:0.0-406.0",
  H2: "h:78.0:0.0-1000.0",
  V1: "v:406.0:0.0-78.0",
} as const;

export const PLACA_2 = {
  anchoMm: 1000,
  altoMm: 500,
  cortes: [corte(P2.H1, [0, 38, 406, 38], 3), corte(P2.H2, [0, 78, 1000, 78], 1), corte(P2.V1, [406, 0, 406, 78], 2)],
  piezas: [pieza(0, "A", 0, 0, 404, 36), pieza(1, "A", 0, 40, 404, 36)],
};

/** Las 4 piezas del gabinete (las cajas de los <path> de su SVG): A, B, C, C. */
export const PIEZAS_GABINETE: PiezaPlaca[] = [
  pieza(0, "A", 10, 10, 799.56, 399.56),
  pieza(1, "B", 10, 412.5, 763.78, 399.78),
  pieza(2, "C", 10, 815.2, 699.78, 399.78),
  pieza(3, "C", 10, 1217.9, 699.78, 399.78),
];
export const MEDIDAS_GABINETE = { anchoMm: 2800, altoMm: 2070 };

export const GABINETE: CortePlaca[] = [
  corte("v:7.0:0.0-2070.0", [7, 2070, 7, 0], 1),
  corte("h:7.0:10.0-2800.0", [10, 7, 2800, 7], 1),
  corte("v:809.5:10.0-2070.0", [809.5, 2070, 809.5, 10], 1),
  corte("h:409.5:10.0-809.5", [10, 409.5, 809.5, 409.5], 2),
  corte("h:812.2:10.0-809.5", [10, 812.2, 809.5, 812.2], 2),
  corte("h:1214.9:10.0-809.5", [10, 1214.9, 809.5, 1214.9], 2),
  corte("h:1617.6:10.0-809.5", [10, 1617.6, 809.5, 1617.6], 2),
  corte("v:709.7:815.2-1214.9", [709.7, 1214.9, 709.7, 815.2], 3),
  corte("v:709.7:1217.9-1617.6", [709.7, 1617.6, 709.7, 1217.9], 3),
  corte("v:773.7:412.5-812.2", [773.7, 812.2, 773.7, 412.5], 3),
];
