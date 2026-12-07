// R4-25 y R4-26 (docs/spec-r4-seccion-de-cortes.md §5.4): qué cortes delimitan una pieza y estado de los checks a
// partir de los eventos (que solo se agregan). Puro.

import type { CortePlaca, EstadoPlaca, EventoCorte, MarcaCorte, PiezaPlaca } from "./tipos";

/** Margen para comparar decimales: 100 − 96,5 puede no dar exactamente 3,5. */
const EPSILON = 1e-9;

export class SecuenciaDeEventosInvalidaError extends Error {
  constructor(detalle: string) {
    super(`Secuencia de eventos inválida: ${detalle}.`);
    this.name = "SecuenciaDeEventosInvalidaError";
  }
}

/** Cortes que delimitan la pieza: corren a lo largo de uno de sus 4 lados. ASUMIDO: cubriendo al menos la mitad. */
export function cortesDePieza(p: PiezaPlaca, cortes: readonly CortePlaca[], tol: number): string[] {
  const delimita = (fija: number, a: number, b: number, lados: [number, number], desde: number, largo: number) => {
    if (!lados.some((lado) => Math.abs(fija - lado) <= tol + EPSILON)) return false;
    const cubierto = Math.min(Math.max(a, b), desde + largo) - Math.max(Math.min(a, b), desde);
    return cubierto >= largo / 2 - EPSILON;
  };
  return cortes
    .filter((c) => {
      if (c.eje === "vertical") return delimita((c.x1 + c.x2) / 2, c.y1, c.y2, [p.x, p.x + p.ancho], p.y, p.alto);
      if (c.eje === "horizontal") return delimita((c.y1 + c.y2) / 2, c.x1, c.x2, [p.y, p.y + p.alto], p.x, p.ancho);
      return false;
    })
    .map((c) => c.corteId);
}

/** corteId hecho → su marca vigente y la seq del evento que la puso. Valida la secuencia (una sola placa, 1..n). */
function marcasVigentes(eventos: readonly EventoCorte[]): Map<string, { marca: MarcaCorte; seq: number }> {
  const enOrden = [...eventos].sort((a, b) => a.seq - b.seq);
  const marcas = new Map<string, { marca: MarcaCorte; seq: number }>();
  enOrden.forEach((ev, i) => {
    const primera = enOrden[0].placa;
    if (ev.placa.sha256 !== primera.sha256 || ev.placa.posicion !== primera.posicion) {
      throw new SecuenciaDeEventosInvalidaError("hay eventos de más de una placa");
    }
    if (ev.seq !== i + 1) throw new SecuenciaDeEventosInvalidaError(`se esperaba seq ${i + 1} y vino ${ev.seq}`);
    if (ev.tipo === "reinicio") marcas.clear();
    else if (ev.corteId === null) return; // solo `reinicio` va sin corte
    else if (ev.tipo === "deshecho") marcas.delete(ev.corteId);
    // Un `hecho` repetido se ignora: queda la primera marca, la de quien cortó.
    else if (!marcas.has(ev.corteId)) {
      marcas.set(ev.corteId, { marca: { erpUsuario: ev.erpUsuario, nombre: ev.nombre, en: ev.en }, seq: ev.seq });
    }
  });
  return marcas;
}

export function plegarEventos(eventos: readonly EventoCorte[]): EstadoPlaca {
  const marcas = marcasVigentes(eventos);
  // Validada la secuencia, la última seq es la cantidad de eventos.
  return { seq: eventos.length, hechos: Object.fromEntries([...marcas].map(([id, { marca }]) => [id, marca])) };
}

/** El primer corte del orden propuesto que no está hecho. Es una sugerencia: se puede marcar cualquiera. */
export function siguienteCorte(orden: readonly string[], estado: EstadoPlaca): string | null {
  return orden.find((id) => !Object.hasOwn(estado.hechos, id)) ?? null;
}

/** Índices de las piezas con al menos un corte que las delimita y todos hechos. */
export function piezasCortadas(
  piezas: readonly PiezaPlaca[],
  cortes: readonly CortePlaca[],
  estado: EstadoPlaca,
  tol: number,
): number[] {
  return piezas
    .filter((p) => {
      const propios = cortesDePieza(p, cortes, tol);
      return propios.length > 0 && propios.every((id) => Object.hasOwn(estado.hechos, id));
    })
    .map((p) => p.indice);
}

/** El corteId que revierte «Deshacer» (A-17): el de la marca vigente más nueva; null si no hay ninguno. */
export function objetivoDeshacer(eventos: readonly EventoCorte[]): string | null {
  let objetivo: string | null = null;
  let ultima = 0;
  for (const [corteId, { seq }] of marcasVigentes(eventos)) {
    if (seq > ultima) [objetivo, ultima] = [corteId, seq];
  }
  return objetivo;
}
