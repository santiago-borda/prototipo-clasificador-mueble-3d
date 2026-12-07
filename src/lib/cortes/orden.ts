// R4-20 a R4-24 (docs/spec-r4-seccion-de-cortes.md §5.3): el ORDEN PROPUESTO de los cortes. Puro.
//
// No es el orden de corte del taller. Lo confirmado es que primero van los cortes que cruzan toda la placa (nivel 1);
// dentro de un nivel, el desempate es neutral y no tiene significado de taller (D-R4-1). La dirección no es criterio.
// «Vertical» y «horizontal» son direcciones del dibujo: la pantalla no las muestra. Qué significa «vertical» para
// Casa Mueble sigue sin confirmar (consulta 61).

import type { CortePlaca, EstrategiaOrden } from "./tipos";

export const ORDEN_VERSION = "orden-propuesto/1";

/** Claves de un corte: nivel (sin nivel, al final), coordenada fija e inicio. */
function claves(c: CortePlaca): [number, number, number] {
  const nivel = c.nivel ?? Number.MAX_SAFE_INTEGER;
  if (c.eje === "vertical") return [nivel, (c.x1 + c.x2) / 2, Math.min(c.y1, c.y2)];
  if (c.eje === "horizontal") return [nivel, (c.y1 + c.y2) / 2, Math.min(c.x1, c.x2)];
  // Oblicua: el extremo menor por (x, y).
  const primeroEs1 = c.x1 < c.x2 || (c.x1 === c.x2 && c.y1 <= c.y2);
  return primeroEs1 ? [nivel, c.x1, c.y1] : [nivel, c.x2, c.y2];
}

function comparar(a: CortePlaca, b: CortePlaca): number {
  const [ka, kb] = [claves(a), claves(b)];
  return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || (a.corteId < b.corteId ? -1 : a.corteId > b.corteId ? 1 : 0);
}

export const ordenPorNiveles: EstrategiaOrden = (cortes) => [...new Set([...cortes].sort(comparar).map((c) => c.corteId))];

/** La estrategia vigente. Cambiarla = reemplazar esta línea y subir ORDEN_VERSION. */
export const ordenarCortes: EstrategiaOrden = ordenPorNiveles;
