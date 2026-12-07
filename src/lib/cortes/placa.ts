// R4-09 y R4-12 a R4-19 (docs/spec-r4-seccion-de-cortes.md §5.1, §5.2, §5.5): SVG de OpenCutList → datos de una
// placa. Puro: se devuelven solo números y textos; el SVG crudo no sale de acá.
//
// Los niveles de los cortes son una LECTURA GEOMÉTRICA no confirmada con Casa Mueble (A-11, A-12), no un orden de
// corte. El espesor de sierra y el refilado tampoco están confirmados (consulta 62).

import { PARAMETROS_POR_DEFECTO } from "./tipos";
import type {
  CortePlaca,
  EjeCorte,
  LecturaPlaca,
  MotivoPlacaIlegible,
  ParametrosPlaca,
  PiezaPlaca,
  RefPlaca,
} from "./tipos";
import { leerXmlAcotado, type NodoXml } from "./xml";

export const PERFIL_OCL_7_1 = { piezas: "OCL_PART", cortes: "OCL_CUT" } as const; // un SVG de Casa Mueble distinto = otro perfil

/** A-09: tope por cada .svg descomprimido. */
const SVG_MAX_BYTES = 2 * 1024 * 1024;
/** Margen para comparar decimales: 799,66 − 799,56 no da exactamente 0,1. */
const EPSILON = 1e-9;

// --- Identificadores (§5.1) ---

export function placaIdDe(ref: RefPlaca): string {
  return `${ref.sha256}-${ref.posicion}`;
}

export function leerPlacaId(texto: string): RefPlaca | null {
  const m = /^([0-9a-f]{64})-([1-9]|[1-4][0-9]|50)$/.exec(texto);
  return m ? { sha256: m[1], posicion: Number(m[2]) } : null;
}

const f = (n: number) => {
  const texto = n.toFixed(1);
  return texto === "-0.0" ? "0.0" : texto;
};

export function corteIdDe(c: Pick<CortePlaca, "x1" | "y1" | "x2" | "y2" | "eje">): string {
  if (c.eje === "vertical") return `v:${f((c.x1 + c.x2) / 2)}:${f(Math.min(c.y1, c.y2))}-${f(Math.max(c.y1, c.y2))}`;
  if (c.eje === "horizontal") return `h:${f((c.y1 + c.y2) / 2)}:${f(Math.min(c.x1, c.x2))}-${f(Math.max(c.x1, c.x2))}`;
  const primeroEs1 = c.x1 < c.x2 || (c.x1 === c.x2 && c.y1 <= c.y2);
  const [xa, ya, xb, yb] = primeroEs1 ? [c.x1, c.y1, c.x2, c.y2] : [c.x2, c.y2, c.x1, c.y1];
  return `o:${f(xa)},${f(ya)}-${f(xb)},${f(yb)}`;
}

// --- Lectura ---

const MENSAJES: Record<MotivoPlacaIlegible, string> = {
  "svg-ilegible": "El archivo no es un SVG legible. Exportá de nuevo el diagrama de corte desde OpenCutList (formato SVG).",
  "xml-no-soportado": "El SVG usa XML que no se admite (DOCTYPE con definiciones, entidades propias, CDATA o instrucciones de proceso). Exportá de nuevo el diagrama desde OpenCutList.",
  "demasiado-grande": "El SVG supera el tamaño máximo que se puede leer.",
  "escala-no-soportada": "El SVG no está en escala 1 unidad = 1 mm (width y height en mm iguales al viewBox). Exportá de nuevo el diagrama en milímetros.",
  "sin-piezas": "El SVG no trae el grupo de piezas de OpenCutList: no es un diagrama de corte.",
  "transform-no-soportado": "El SVG trae transformaciones (transform): solo se lee tal como lo exporta OpenCutList.",
};

const rechazo = (motivo: MotivoPlacaIlegible): LecturaPlaca => ({ ok: false, motivo, mensaje: MENSAJES[motivo] });

const NUMERO = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/** Número de un atributo; NaN si falta o no es un número (Number("") daría 0). */
function numero(valor: string | undefined): number {
  const texto = valor?.trim() ?? "";
  return NUMERO.test(texto) ? Number(texto) : Number.NaN;
}

interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const TOKEN_PATH = /[ \t\n,]*([MLHVZ]|[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)/y;

/** Caja de un `d` con solo M, L, H, V y Z absolutos; null si trae otra cosa (curvas, comandos relativos). */
function cajaDePath(d: string): Caja | null {
  const texto = d.trim();
  const tokens: string[] = [];
  for (TOKEN_PATH.lastIndex = 0; TOKEN_PATH.lastIndex < texto.length; ) {
    const m = TOKEN_PATH.exec(texto);
    if (!m) return null;
    tokens.push(m[1]);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  let comando = "";
  let x = 0;
  let y = 0;
  let i = 0;
  const siguiente = () => numero(tokens[i++]);
  while (i < tokens.length) {
    if (/^[MLHVZ]$/.test(tokens[i])) {
      comando = tokens[i++];
      continue;
    }
    if (comando === "M" || comando === "L") {
      x = siguiente();
      y = siguiente();
    } else if (comando === "H") x = siguiente();
    else if (comando === "V") y = siguiente();
    else return null; // número sin comando o después de Z
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    xs.push(x);
    ys.push(y);
  }
  if (xs.length < 3) return null;
  // Sin `Math.min(...xs)`: con cientos de miles de puntos desborda la pila.
  const minX = xs.reduce((a, b) => Math.min(a, b));
  const minY = ys.reduce((a, b) => Math.min(a, b));
  return { x: minX, y: minY, ancho: xs.reduce((a, b) => Math.max(a, b)) - minX, alto: ys.reduce((a, b) => Math.max(a, b)) - minY };
}

/** El elemento y todos sus descendientes, en orden de documento (la profundidad ya está acotada por el lector). */
function recorrer(nodo: NodoXml): NodoXml[] {
  return [nodo, ...nodo.hijos.flatMap(recorrer)];
}

function leerPiezas(grupo: NodoXml): { piezas: PiezaPlaca[]; piezasIlegibles: number } {
  const nodos = recorrer(grupo);
  const textos = nodos
    .filter((n) => n.nombre === "text")
    .map((n) => ({
      x: numero(n.atributos.x),
      y: numero(n.atributos.y),
      letra: recorrer(n).map((h) => h.texto).join("").trim(),
    }))
    .filter((t) => t.letra !== "");

  const piezas: PiezaPlaca[] = [];
  let piezasIlegibles = 0;
  for (const forma of nodos) {
    if (forma.nombre !== "path" && forma.nombre !== "rect") continue;
    const a = forma.atributos;
    const caja =
      forma.nombre === "rect"
        ? { x: numero(a.x), y: numero(a.y), ancho: numero(a.width), alto: numero(a.height) }
        : cajaDePath(a.d ?? "");
    if (!caja || ![caja.x, caja.y, caja.ancho, caja.alto].every(Number.isFinite) || caja.ancho <= 0 || caja.alto <= 0) {
      piezasIlegibles += 1;
      continue;
    }
    // La letra va con la pieza por coordenadas, no por anidamiento ni por id (los id se repiten).
    const dentro = textos.filter(
      (t) => t.x >= caja.x && t.x <= caja.x + caja.ancho && t.y >= caja.y && t.y <= caja.y + caja.alto,
    );
    piezas.push({ indice: piezas.length, letra: dentro.length === 1 ? dentro[0].letra : null, ...caja });
  }
  return { piezas, piezasIlegibles };
}

function ejeDe(x1: number, y1: number, x2: number, y2: number, tolerancia: number): EjeCorte {
  if (Math.abs(y1 - y2) <= tolerancia + EPSILON) return "horizontal";
  if (Math.abs(x1 - x2) <= tolerancia + EPSILON) return "vertical";
  return "oblicua";
}

/** null si alguna línea no tiene sus cuatro coordenadas: perder un corte en silencio sería peor que no leer. */
function leerCortes(grupo: NodoXml, tolerancia: number): { cortes: CortePlaca[]; cortesUnificados: number } | null {
  const porId = new Map<string, CortePlaca>();
  let cortesUnificados = 0;
  for (const nodo of recorrer(grupo)) {
    if (nodo.nombre !== "line") continue;
    const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((a) => numero(nodo.atributos[a]));
    if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
    const eje = ejeDe(x1, y1, x2, y2, tolerancia);
    const corteId = corteIdDe({ x1, y1, x2, y2, eje });
    if (porId.has(corteId)) cortesUnificados += 1;
    else porId.set(corteId, { corteId, x1, y1, x2, y2, largoMm: Math.hypot(x2 - x1, y2 - y1), eje, nivel: null });
  }
  return { cortes: [...porId.values()], cortesUnificados };
}

/** Un corte alineado con los ejes, visto como coordenada fija y tramo. */
function tramo(c: CortePlaca) {
  return c.eje === "vertical"
    ? { fijo: (c.x1 + c.x2) / 2, desde: Math.min(c.y1, c.y2), hasta: Math.max(c.y1, c.y2) }
    : { fijo: (c.y1 + c.y2) / 2, desde: Math.min(c.x1, c.x2), hasta: Math.max(c.x1, c.x2) };
}

/** §5.2. Modifica `nivel` en los cortes recién leídos. */
function asignarNiveles(cortes: CortePlaca[], anchoMm: number, altoMm: number, p: ParametrosPlaca): void {
  const t = p.toleranciaContactoMm + EPSILON;
  for (const c of cortes) {
    if (c.eje === "oblicua") continue;
    const medida = c.eje === "horizontal" ? anchoMm : altoMm;
    if (c.largoMm >= medida - p.holguraNivel1Mm - EPSILON) c.nivel = 1;
  }

  /** Nivel del apoyo más bajo de un extremo: 0 en el borde de la placa; null si no se apoya en nada. */
  const apoyo = (c: CortePlaca, extremo: "desde" | "hasta", conNivel: readonly CortePlaca[]): number | null => {
    const propio = tramo(c);
    const punta = propio[extremo];
    const medida = c.eje === "horizontal" ? anchoMm : altoMm;
    if (punta <= t || punta >= medida - t) return 0;
    const niveles = conNivel
      .filter((k) => k.eje !== c.eje)
      .filter((k) => {
        const otro = tramo(k);
        return Math.abs(punta - otro.fijo) <= t && propio.fijo >= otro.desde - t && propio.fijo <= otro.hasta + t;
      })
      .map((k) => k.nivel as number);
    return niveles.length > 0 ? Math.min(...niveles) : null;
  };

  for (let cambio = true; cambio; ) {
    cambio = false;
    // Foto fija de la pasada: así el resultado no depende del orden del documento.
    const conNivel = cortes.filter((c) => c.nivel !== null && c.eje !== "oblicua");
    for (const c of cortes) {
      if (c.nivel !== null || c.eje === "oblicua") continue;
      const desde = apoyo(c, "desde", conNivel);
      const hasta = apoyo(c, "hasta", conNivel);
      if (desde === null || hasta === null) continue;
      c.nivel = 1 + Math.max(desde, hasta);
      cambio = true;
    }
  }
}

export function leerPlaca(
  bytes: Uint8Array,
  p: ParametrosPlaca = PARAMETROS_POR_DEFECTO,
  perfil: typeof PERFIL_OCL_7_1 = PERFIL_OCL_7_1,
): LecturaPlaca {
  if (bytes.length > SVG_MAX_BYTES) return rechazo("demasiado-grande");
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return rechazo("svg-ilegible");
  }
  const xml = leerXmlAcotado(texto);
  if (!xml.ok) return rechazo(xml.motivo);
  const svg = xml.raiz;
  if (svg.nombre !== "svg") return rechazo("svg-ilegible");

  const mm = /^(\d+(?:\.\d+)?)mm$/;
  const anchoMm = Number(mm.exec(svg.atributos.width ?? "")?.[1]);
  const altoMm = Number(mm.exec(svg.atributos.height ?? "")?.[1]);
  const viewBox = (svg.atributos.viewBox ?? "").trim().split(/[\s,]+/).map(numero);
  const escala = [0, 0, anchoMm, altoMm];
  if (!(anchoMm > 0) || !(altoMm > 0) || viewBox.length !== 4 || !viewBox.every((v, i) => Math.abs(v - escala[i]) <= 1e-6)) {
    return rechazo("escala-no-soportada");
  }

  // El contenedor es un <g> hijo directo de <svg> con el id exacto: por prefijo se tomaría también cada pieza (V1).
  const grupo = (id: string) => svg.hijos.find((h) => h.nombre === "g" && h.atributos.id === id);
  const grupoPiezas = grupo(perfil.piezas);
  const grupoCortes = grupo(perfil.cortes);
  if (!grupoPiezas) return rechazo("sin-piezas");
  const conTransform = [grupoPiezas, grupoCortes].some((g) => g && recorrer(g).some((n) => "transform" in n.atributos));
  if (conTransform || "transform" in svg.atributos) return rechazo("transform-no-soportado");

  const { piezas, piezasIlegibles } = leerPiezas(grupoPiezas);
  let cortes: CortePlaca[] | null = null;
  let cortesUnificados = 0;
  if (grupoCortes) {
    const leidos = leerCortes(grupoCortes, p.toleranciaPiezaMm);
    if (!leidos) return rechazo("svg-ilegible");
    ({ cortes, cortesUnificados } = leidos);
    asignarNiveles(cortes, anchoMm, altoMm, p);
  }
  return { ok: true, anchoMm, altoMm, piezas, piezasIlegibles, cortes, cortesUnificados };
}

/** Diagrama de tira de canto, no una placa (A-27): sin OCL_CUT y alto ≤ ALTO_MAX_CANTO_MM. */
export const ALTO_MAX_CANTO_MM = 100;

export function esDiagramaCanto(lectura: Extract<LecturaPlaca, { ok: true }>): boolean {
  return lectura.cortes === null && lectura.altoMm <= ALTO_MAX_CANTO_MM;
}

/** Pares de tramos colineales que podrían ser un solo corte partido (A-24). No cambia los cortes. */
export function tramosContiguos(cortes: readonly CortePlaca[], tol: number): [string, string][] {
  const t = tol + EPSILON;
  const tramos = cortes
    .filter((c) => c.eje !== "oblicua")
    .map((c) => ({ id: c.corteId, eje: c.eje, ...tramo(c) }))
    .sort((a, b) => a.desde - b.desde || a.hasta - b.hasta || (a.id < b.id ? -1 : 1));

  const pares: [string, string][] = [];
  tramos.forEach((a, i) => {
    for (const b of tramos.slice(i + 1)) {
      if (b.eje !== a.eje || Math.abs(b.fijo - a.fijo) > t || b.desde > a.hasta + t) continue;
      // La unión: lo que se superponen o, si apenas se tocan, el hueco entre los dos.
      const fin = Math.min(a.hasta, b.hasta);
      const [inicioUnion, finUnion] = [Math.min(b.desde, fin), Math.max(b.desde, fin)];
      const separados = tramos.some(
        (otro) =>
          otro.eje !== a.eje &&
          otro.fijo >= inicioUnion - t &&
          otro.fijo <= finUnion + t &&
          otro.desde < a.fijo - t &&
          otro.hasta > a.fijo + t,
      );
      if (!separados) pares.push([a.id, b.id]);
    }
  });
  return pares;
}
