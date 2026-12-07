// src/lib/cortes/tipos.ts — R4 (docs/spec-r4-seccion-de-cortes.md §5.1). Copia literal de la spec.

export type EjeCorte = "vertical" | "horizontal" | "oblicua";

/** Una pieza de OCL_PART: caja en mm, ejes del SVG (y crece hacia abajo). */
export interface PiezaPlaca {
  /** Orden en el documento, 0-based. */
  indice: number;
  /** El único <text> no vacío que cae dentro de la caja; null si hay cero o más de uno. */
  letra: string | null;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Una línea de OCL_CUT, unificada si se repite. */
export interface CortePlaca {
  /** Identificador estable que sale de la geometría (ver `corteIdDe`). */
  corteId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  largoMm: number;
  eje: EjeCorte;
  /** Lectura geométrica (§5.2): 1 cruza la placa; null si no se pudo leer. */
  nivel: number | null;
}

export type MotivoPlacaIlegible =
  | "svg-ilegible"          // no es XML bien formado o la raíz no es <svg>
  | "xml-no-soportado"      // DOCTYPE con subconjunto interno, entidades propias, CDATA o instrucciones de proceso
  | "demasiado-grande"      // más bytes o elementos que el tope
  | "escala-no-soportada"   // width/height en mm distintos del viewBox 0 0 W H
  | "sin-piezas"            // no hay <g id="OCL_PART">
  | "transform-no-soportado";

export type LecturaPlaca =
  | { ok: false; motivo: MotivoPlacaIlegible; mensaje: string }
  | {
      ok: true;
      anchoMm: number;
      altoMm: number;
      piezas: PiezaPlaca[];
      /** Formas de OCL_PART que no se pudieron leer (curvas, relativas): se avisan, no se dibujan. */
      piezasIlegibles: number;
      /** null: el SVG no trae OCL_CUT (se exportó sin «mostrar cortes»). */
      cortes: CortePlaca[] | null;
      /** Líneas repetidas que se unificaron en un solo corte. */
      cortesUnificados: number;
    };

export interface ParametrosPlaca {
  toleranciaContactoMm: number; // 3.5 (A-11)
  holguraNivel1Mm: number;      // 30 (A-11)
  toleranciaPiezaMm: number;    // 0.1 (el CSV redondea a 0,1 mm)
}

export const PARAMETROS_POR_DEFECTO: ParametrosPlaca = { toleranciaContactoMm: 3.5, holguraNivel1Mm: 30, toleranciaPiezaMm: 0.1 };

/** Fila del CSV que sirve para asignar códigos (sale de `CsvPiece`). */
export interface FilaParaPlaca {
  letra: string;
  codigo: string;
  nombre: string;
  material: string;
  /** Crudas (L, A); si faltan, las finales. */
  medidasLA: [number, number];
  cantidad: number;
}

export interface PiezaConCodigo extends PiezaPlaca {
  codigo: string | null;
  /** La caja coincide como A × L en lugar de L × A. */
  rotada: boolean;
}

export interface AsignacionPlaca {
  /** null: no se pudo saber (A-04). */
  material: string | null;
  piezas: PiezaConCodigo[];
  avisos: string[];
}

export type TipoEvento = "hecho" | "deshecho" | "reinicio";

/** Una placa dentro de un envío (D-R4-4). */
export interface RefPlaca {
  /** sha256 de los bytes del .svg: 64 caracteres hexadecimales en minúsculas. */
  sha256: string;
  /** 1-based, en el orden binario de nombres del zip; 1 si el .svg vino suelto. */
  posicion: number;
}

export interface EventoCorte {
  placa: RefPlaca;
  /** 1, 2, 3… por (trabajo, placa.sha256, placa.posicion), sin huecos. */
  seq: number;
  tipo: TipoEvento;
  /** null solo en `reinicio`. */
  corteId: string | null;
  erpUsuario: string;
  nombre: string | null;
  /** ISO 8601 UTC, hora del servidor. */
  en: string;
}

export interface MarcaCorte {
  erpUsuario: string;
  nombre: string | null;
  en: string;
}

export interface EstadoPlaca {
  /** seq del último evento (0 sin eventos). */
  seq: number;
  /** corteId → quién y cuándo lo marcó: el PRIMER `hecho` desde que el corte quedó sin hacer (§5.4). */
  hechos: Record<string, MarcaCorte>;
}

/** Una estrategia de orden: recibe los cortes y devuelve sus corteId, todos, sin repetir. */
export type EstrategiaOrden = (cortes: readonly CortePlaca[]) => string[];
