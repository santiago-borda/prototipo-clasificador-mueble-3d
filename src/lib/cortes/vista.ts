// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): lógica de vista de la sección de cortes. Pura (TR4-18): rótulos,
// textos, qué se toca en el dibujo y el estado que se ve de una placa. Los componentes de
// src/components/erp/cortes/ solo dibujan lo que sale de acá.
//
// La pantalla nunca dice «vertical» ni «horizontal» (D-R4-1): `CortePlaca.eje` es un nombre interno.

import { shortCode } from "@/model/ids";
import { cortesDeBorde, piezasCortadas, siguienteCorte } from "./estado";
import { PARAMETROS_POR_DEFECTO, type CortePlaca, type EstadoPlaca, type PiezaPlaca, type TipoEvento } from "./tipos";

// --- La respuesta de la API (§5.6), como la lee la pantalla ---

export interface PiezaApi extends PiezaPlaca {
  codigo: string | null;
  /** null sin código; "" si el CSV no trae nombre. */
  nombre: string | null;
  qrId: string | null;
  /** [L, A, E] finales del CSV; null sin código (A-23). */
  finalesMm: [number, number, number] | null;
  rotada: boolean;
  /** Los cortes que la delimitan (incluidos los de borde). */
  cortes: string[];
}

interface PlacaApiComun {
  placaId: string;
  posicion: number;
  nombre: string;
}

export interface PlacaApiOk extends PlacaApiComun {
  lectura: "ok";
  anchoMm: number;
  altoMm: number;
  material: string | null;
  cortesHechos: number;
  piezas: PiezaApi[];
  /** null: el SVG no trae OCL_CUT. */
  cortes: CortePlaca[] | null;
  orden: string[];
  avisos: string[];
}

export type PlacaApi =
  | PlacaApiOk
  | (PlacaApiComun & { lectura: "ilegible"; mensaje: string })
  | (PlacaApiComun & { lectura: "canto"; anchoMm: number; altoMm: number; mensaje: string });

export interface RespuestaCortes {
  trabajoUuid: string;
  ordenVersion: string;
  svg: { estado: "ausente" } | { estado: "error"; mensaje: string } | { estado: "guardado" };
  placas: PlacaApi[];
}

export interface EventoApi {
  seq: number;
  tipo: TipoEvento;
  corteId: string | null;
  usuario: string;
  en: string;
}

export interface EstadoPlacaApi {
  trabajoUuid: string;
  placaId: string;
  seq: number;
  hechos: { corteId: string; usuario: string; en: string }[];
  registro: EventoApi[];
}

// --- Números y textos ---

/** Milímetros redondeados a 0,1, con coma decimal y sin separador de miles: «980», «799,6». */
export function formatoMm(n: number): string {
  const r = Math.round(n * 10) / 10;
  return (Object.is(r, -0) ? 0 : r).toString().replace(".", ",");
}

const medidas = (a: number, b: number) => `${formatoMm(a)} × ${formatoMm(b)}`;

export const TEXTO_ORDEN_PROPUESTO =
  "Orden propuesto: primero los cortes que cruzan toda la placa. El resto es una lectura geométrica del diagrama, no confirmada con Casa Mueble.";

/** «Corte <n> · …»: posición en el dibujo, sin dirección (D-R4-1). Un corte de borde (D-R4-5) dice solo «junto al borde». */
export function textoCorte(c: CortePlaca, n: number, deBorde: boolean): string {
  if (deBorde) return `Corte ${n} · junto al borde`;
  const largo = `largo ${formatoMm(c.largoMm)} mm`;
  if (c.eje === "oblicua") return `Corte ${n} · inclinado · ${largo}`;
  const lugar =
    c.eje === "vertical" ? `a ${formatoMm((c.x1 + c.x2) / 2)} mm del borde izquierdo` : `a ${formatoMm((c.y1 + c.y2) / 2)} mm del borde superior`;
  return `Corte ${n} · ${lugar} · ${largo}${c.nivel === 1 ? " · cruza toda la placa" : ""}`;
}

/** El nombre del CSV; sin nombre, como el visor («Pieza C04»); sin código, la letra. */
export function nombreVisible(p: PiezaApi): string {
  if (p.nombre) return p.nombre;
  if (p.codigo) return `Pieza ${shortCode(p.codigo)}`;
  return p.letra ? `Pieza ${p.letra} (sin código)` : "Pieza sin código";
}

/** «C01», o la letra sin código. */
const rotuloCorto = (p: PiezaApi) => (p.codigo ? shortCode(p.codigo) : (p.letra ?? "?"));

/** Las medidas que se escriben: L × A finales del CSV (también rotada, A-23); sin código, la caja del SVG. */
const medidasDe = (p: PiezaApi): [number, number] => (p.finalesMm ? [p.finalesMm[0], p.finalesMm[1]] : [p.ancho, p.alto]);

export function ariaPieza(p: PiezaApi, cortada: boolean): string {
  const [a, b] = medidasDe(p);
  return `Pieza ${rotuloCorto(p)}, ${formatoMm(a)} por ${formatoMm(b)}${cortada ? ", cortada" : ""}`;
}

export function etiquetaPestana(p: PlacaApi): string {
  if (p.lectura === "canto") return `Canto · ${p.nombre}`;
  if (p.lectura === "ilegible") return `Placa ${p.posicion} · no se pudo leer`;
  return `Placa ${p.posicion} · ${p.material ?? "material sin identificar"}`;
}

/** Hora de Buenos Aires, «14:05». `hourCycle`: sin él, es-AR da «2:05 p. m.» (precisión de R4-F, §14). */
export function horaCorta(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" });
}

/** Una línea del registro: «14:05 · Ana marcó el corte 3». El número es la posición en el orden propuesto. */
export function textoRegistro(e: EventoApi, orden: readonly string[]): string {
  const hora = horaCorta(e.en);
  if (e.tipo === "reinicio") return `${hora} · ${e.usuario} reinició la placa`;
  const n = e.corteId === null ? -1 : orden.indexOf(e.corteId);
  const cual = n >= 0 ? `el corte ${n + 1}` : "un corte";
  return `${hora} · ${e.usuario} ${e.tipo === "hecho" ? "marcó" : "desmarcó"} ${cual}`;
}

// --- Rótulos en la placa (§6.5) ---

export interface LineaRotulo {
  texto: string;
  /** Tamaño de la letra en mm del viewBox. */
  fuenteMm: number;
}

/**
 * Las líneas del rótulo de una pieza: código y medidas, solo el código, o ninguna. `angosto` = pantalla `< sm`
 * (código corto y mínimo del 3 % del ancho de la placa); `ancho` = `≥ sm` (código completo, mínimo 1,5 %).
 */
export function rotulosPieza(p: PiezaApi, anchoPlacaMm: number, pantalla: "angosto" | "ancho"): LineaRotulo[] {
  const principal = p.codigo ? (pantalla === "angosto" ? shortCode(p.codigo) : p.codigo) : (p.letra ?? "?");
  const segunda = medidas(...medidasDe(p));
  const minimo = (pantalla === "angosto" ? 0.03 : 0.015) * anchoPlacaMm;
  const porAncho = (texto: string) => p.ancho / (0.6 * texto.length);
  const codigo = Math.min(0.35 * p.alto, porAncho(principal));
  const medida = Math.min(0.25 * p.alto, porAncho(segunda));
  if (codigo >= minimo && medida >= minimo) {
    return [
      { texto: principal, fuenteMm: codigo },
      { texto: segunda, fuenteMm: medida },
    ];
  }
  const solo = Math.min(0.5 * p.alto, porAncho(principal));
  return solo >= minimo ? [{ texto: principal, fuenteMm: solo }] : [];
}

// --- Tocar el dibujo (A-25) ---

export const RADIO_TOQUE_PX = 22;

function distanciaAlSegmento(pt: { x: number; y: number }, c: CortePlaca): number {
  const dx = c.x2 - c.x1;
  const dy = c.y2 - c.y1;
  const largo2 = dx * dx + dy * dy;
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - c.x1) * dx + (pt.y - c.y1) * dy) / largo2));
  return Math.hypot(pt.x - (c.x1 + t * dx), pt.y - (c.y1 + t * dy));
}

const contiene = (p: PiezaPlaca, pt: { x: number; y: number }) => pt.x >= p.x && pt.x <= p.x + p.ancho && pt.y >= p.y && pt.y <= p.y + p.alto;

/**
 * Qué se tocó: el corte más cercano si está a ≤ 22 px (dentro de una pieza, a ≤ min(22, ¼ de su lado menor en px));
 * si no, la pieza que contiene el punto; si no, nada. Empate de distancia: `corteId` en orden binario.
 */
export function objetivoDelToque(
  punto: { x: number; y: number },
  piezas: readonly PiezaPlaca[],
  cortes: readonly CortePlaca[],
  pxPorMm: number,
): { tipo: "corte"; corteId: string } | { tipo: "pieza"; indice: number } | null {
  let cercano: { corteId: string; d: number } | null = null;
  for (const c of cortes) {
    const d = distanciaAlSegmento(punto, c) * pxPorMm;
    if (!cercano || d < cercano.d || (d === cercano.d && c.corteId < cercano.corteId)) cercano = { corteId: c.corteId, d };
  }
  const pieza = piezas.find((p) => contiene(p, punto));
  const limite = pieza ? Math.min(RADIO_TOQUE_PX, (Math.min(pieza.ancho, pieza.alto) * pxPorMm) / 4) : RADIO_TOQUE_PX;
  if (cercano && cercano.d <= limite) return { tipo: "corte", corteId: cercano.corteId };
  return pieza ? { tipo: "pieza", indice: pieza.indice } : null;
}

// --- Estado que se ve de una placa ---

export interface VistaPlaca {
  hechos: ReadonlySet<string>;
  siguiente: string | null;
  /** Índices de las piezas cortadas (sin contar los cortes de borde, D-R4-5). */
  cortadas: ReadonlySet<number>;
  deBorde: ReadonlySet<string>;
  /** corteId → posición en el orden propuesto (1-based). */
  numero: ReadonlyMap<string, number>;
  contador: { hechos: number; total: number };
}

/** `hechos`: los corteId marcados según la API (`EstadoPlacaApi.hechos`). */
export function vistaDePlaca(placa: PlacaApiOk, hechos: readonly string[]): VistaPlaca {
  const cortes = placa.cortes ?? [];
  const propios = new Set(cortes.map((c) => c.corteId));
  const marcados = new Set(hechos.filter((id) => propios.has(id)));
  // Para las funciones de estado.ts solo importa qué cortes están hechos, no quién ni cuándo.
  const estado: EstadoPlaca = { seq: 0, hechos: Object.fromEntries([...marcados].map((id) => [id, { erpUsuario: "", nombre: null, en: "" }])) };
  const medidasPlaca = { anchoMm: placa.anchoMm, altoMm: placa.altoMm };
  return {
    hechos: marcados,
    siguiente: siguienteCorte(placa.orden, estado),
    cortadas: new Set(piezasCortadas(placa.piezas, cortes, estado, medidasPlaca, PARAMETROS_POR_DEFECTO)),
    deBorde: new Set(cortesDeBorde(placa.piezas, cortes, medidasPlaca, PARAMETROS_POR_DEFECTO)),
    numero: new Map(placa.orden.map((id, i) => [id, i + 1])),
    contador: { hechos: marcados.size, total: cortes.length },
  };
}

export interface ResumenPieza {
  /** Los cortes que la delimitan y no son de borde. */
  cortes: { hechos: number; total: number };
  /** Los de borde (refilado); null si no tiene. */
  refilado: { hechos: number; total: number } | null;
}

export function resumenDePieza(p: PiezaApi, v: VistaPlaca): ResumenPieza {
  const contar = (ids: string[]) => ({ hechos: ids.filter((id) => v.hechos.has(id)).length, total: ids.length });
  const borde = p.cortes.filter((id) => v.deBorde.has(id));
  return { cortes: contar(p.cortes.filter((id) => !v.deBorde.has(id))), refilado: borde.length > 0 ? contar(borde) : null };
}

export function textoCortesDePieza(r: ResumenPieza): string {
  return r.cortes.total === 0 ? "Cortes de la pieza: sin cortes asociados" : `Cortes de la pieza: ${r.cortes.hechos} de ${r.cortes.total}`;
}

/** «hecho», «sin hacer» o, con más de un corte de borde a medias, «1 de 2»; null si la pieza no tiene refilado. */
export function textoRefilado(r: ResumenPieza): string | null {
  if (!r.refilado) return null;
  const { hechos, total } = r.refilado;
  const estado = hechos === total ? "hecho" : hechos === 0 ? "sin hacer" : `${hechos} de ${total}`;
  return `Refilado junto al borde: ${estado}`;
}

// --- Errores de la API (§5.6) → qué hace la pantalla (§6.5). Ningún código técnico llega a la vista ---

export const TEXTO_SIN_SVG = "Este envío no trae el diagrama de placas (SVG). El resto del proyecto funciona igual.";

/** Lo que mandó la API cuando no respondió 200. `status: null`: no hubo respuesta (sin conexión). */
export interface ErrorApi {
  status: number | null;
  error: string | null;
}

export type QueHacer =
  /** El pedido se puede repetir igual: «No se guardó: <texto>» con «Reintentar». */
  | { tipo: "reintentar"; texto: string }
  /** 409: la respuesta trae el `estado`; la pantalla lo toma y explica. */
  | { tipo: "conflicto"; texto: string }
  /** Repetirlo no sirve: se explica qué hacer. */
  | { tipo: "explicar"; texto: string }
  /** 404 `envio-nuevo`: avisar y ofrecer recargar (decisión del equipo, 10/12). */
  | { tipo: "envio-nuevo" }
  | { tipo: "sesion-vencida" };

/** Un POST de eventos que no respondió 200. */
export function queHacerConError({ status, error }: ErrorApi): QueHacer {
  if (status === null) return { tipo: "reintentar", texto: "sin conexión" };
  if (status === 401) return { tipo: "sesion-vencida" };
  if (status === 403) return { tipo: "explicar", texto: "No se pudo guardar desde esta página. Volvé a abrir la pantalla desde el ERP." };
  if (status === 404 && error === "envio-nuevo") return { tipo: "envio-nuevo" };
  if (status === 404) return { tipo: "explicar", texto: "Esta placa ya no está en el envío. Tocá «Actualizar»." };
  if (status === 409 && error === "desactualizado") return { tipo: "conflicto", texto: "Otra persona cambió los cortes: se actualizó la lista. Revisá y volvé a intentar." };
  if (status === 409 && error === "nada-que-deshacer") return { tipo: "conflicto", texto: "No había nada para deshacer: se actualizó la lista." };
  if (status === 503) return { tipo: "reintentar", texto: "el sistema está ocupado" };
  return { tipo: "reintentar", texto: "probá de nuevo" };
}

/** El GET de placas que no respondió 200, al abrir la pantalla. `null`: la sesión venció (401). */
export function mensajeDeCarga({ status, error }: ErrorApi): string | null {
  if (status === null) return "Sin conexión. Revisá la red y tocá «Actualizar».";
  if (status === 401) return null;
  if (status === 404 && error === "sin-listado") return "El envío no trae un listado de piezas que se pueda leer. Volvé a enviar el proyecto desde el ERP.";
  if (status === 404) return "Este proyecto todavía no tiene un envío para cortar. Envialo desde el ERP.";
  return "Probá de nuevo en un rato.";
}
