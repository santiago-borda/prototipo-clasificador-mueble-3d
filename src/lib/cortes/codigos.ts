// R4-16 y R4-17 (docs/spec-r4-seccion-de-cortes.md §5.5): letra del SVG → código del CSV, y el qrId de su ficha.
// Puro. El SVG no dice su material (H1): se infiere (A-04).

import type { CsvPiece } from "@/lib/csv-ocl/parse";
import { shortCode } from "@/model/ids";
import type { AsignacionPlaca, FilaParaPlaca, LecturaPlaca, PiezaConCodigo, PiezaPlaca } from "./tipos";

/** Margen para comparar decimales: 980,1 − 980 no da exactamente 0,1. */
const EPSILON = 1e-9;

export function filasParaPlaca(piezas: readonly CsvPiece[]): FilaParaPlaca[] {
  return piezas.map((p) => ({
    letra: p.letter,
    codigo: p.code,
    nombre: p.name,
    material: p.material,
    medidasLA: p.rawLA ? [...p.rawLA] : [p.lengthMm, p.widthMm],
    cantidad: p.quantity,
  }));
}

/** La caja de la pieza contra las medidas de la fila, en las dos orientaciones. null: no coincide. */
function orientacion(pieza: PiezaPlaca, [l, a]: [number, number], tol: number): "L × A" | "A × L" | null {
  const cerca = (x: number, y: number) => Math.abs(x - y) <= tol + EPSILON;
  if (cerca(pieza.ancho, l) && cerca(pieza.alto, a)) return "L × A";
  if (cerca(pieza.ancho, a) && cerca(pieza.alto, l)) return "A × L";
  return null;
}

export function asignarCodigos(
  lectura: Extract<LecturaPlaca, { ok: true }>,
  filas: readonly FilaParaPlaca[],
  tol: number,
): AsignacionPlaca {
  const filasDe = (pieza: PiezaPlaca, material: string) =>
    filas.filter((f) => f.material === material && f.letra === pieza.letra && orientacion(pieza, f.medidasLA, tol) !== null);

  // El material de la placa es el único en el que cada letra tiene una fila cuya medida coincide.
  const conLetra = lectura.piezas.filter((p) => p.letra !== null);
  const candidatos =
    conLetra.length === 0
      ? []
      : [...new Set(filas.map((f) => f.material))].sort().filter((m) => conLetra.every((p) => filasDe(p, m).length > 0));
  const material = candidatos.length === 1 ? candidatos[0] : null;
  const sinCodigo = (p: PiezaPlaca): PiezaConCodigo => ({ ...p, codigo: null, rotada: false });

  if (material === null) {
    const causa =
      candidatos.length > 1
        ? `las letras y medidas coinciden en más de un material (${candidatos.join(", ")})`
        : "ningún material del listado coincide con todas las letras y medidas de la placa";
    return {
      material,
      piezas: lectura.piezas.map(sinCodigo),
      avisos: [`No se pudo saber el material de la placa: ${causa}. Las piezas quedan sin código.`],
    };
  }

  const avisos: string[] = [];
  const piezas = lectura.piezas.map((p): PiezaConCodigo => {
    if (p.letra === null) {
      avisos.push(`Pieza ${p.indice + 1} del diagrama: no se pudo leer su letra, queda sin código.`);
      return sinCodigo(p);
    }
    const posibles = filasDe(p, material);
    if (new Set(posibles.map((f) => f.codigo)).size > 1) {
      avisos.push(`Pieza ${p.indice + 1} del diagrama (letra ${p.letra}): coincide con más de un código, queda sin código.`);
      return sinCodigo(p);
    }
    const [fila] = posibles;
    return { ...p, codigo: fila.codigo, rotada: orientacion(p, fila.medidasLA, tol) === "A × L" };
  });
  return { material, piezas, avisos };
}

/**
 * Clave del mueble en el registro del navegador: los primeros 12 caracteres hexadecimales del UUID del trabajo (un
 * trabajo = un modelo guardado). Corta para que los qrId no sean larguísimos; dentro de un navegador no choca.
 */
export function claveErp(trabajoUuid: string): string {
  return trabajoUuid.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 12);
}

/**
 * Los códigos del listado entero, en orden binario: el arreglo que reciben `qrIdErp` en el visor (`defErp.ts`) y en la
 * API de cortes. Una sola fuente para que los dos armen el mismo qrId.
 */
export function codigosDelListado(piezas: readonly { codigo: string }[]): string[] {
  return piezas.map((p) => p.codigo).sort();
}

/**
 * qrId de una pieza del ERP, el mismo en el visor y en la mini-ficha: `erp-<clave>-<sufijo>`. El sufijo es el último
 * segmento del código en minúsculas, o el código completo si dos códigos terminan igual.
 * `todosLosCodigos` son los del listado ENTERO del trabajo, no los de una placa (V6).
 */
export function qrIdErp(trabajoUuid: string, codigo: string, todosLosCodigos: readonly string[]): string {
  const corto = shortCode(codigo);
  const repetido = todosLosCodigos.filter((c) => shortCode(c) === corto).length > 1;
  return `erp-${claveErp(trabajoUuid)}-${(repetido ? codigo : corto).toLowerCase()}`;
}
