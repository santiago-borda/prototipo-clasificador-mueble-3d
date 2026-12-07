// R4-10 y R4-11 (docs/spec-r4-seccion-de-cortes.md §6.3): lector de XML acotado, escrito a mano. Puro y sin
// dependencias. Acepta solo el subconjunto que usa el SVG de OpenCutList y rechaza lo demás. No ejecuta ni resuelve
// nada: sin red y sin entidades propias ni externas.

export interface NodoXml {
  nombre: string;
  atributos: Record<string, string>;
  hijos: NodoXml[];
  /** Nodos de texto hijos directos, en orden, concatenados. La posición respecto de los hijos no se conserva. */
  texto: string;
}

export type LecturaXml =
  | { ok: true; raiz: NodoXml }
  | { ok: false; motivo: "svg-ilegible" | "xml-no-soportado" | "demasiado-grande" };

type Motivo = Extract<LecturaXml, { ok: false }>["motivo"];

class Rechazo {
  constructor(readonly motivo: Motivo) {}
}

const NOMBRE = String.raw`[\p{L}_:][\p{L}\p{N}_.:\-]*`;
const APERTURA = new RegExp(`<(${NOMBRE})`, "uy");
const ATRIBUTO = new RegExp(`[ \\t\\n]+(${NOMBRE})[ \\t\\n]*=[ \\t\\n]*(?:"([^<"]*)"|'([^<']*)')`, "uy");
const FIN_APERTURA = /[ \t\n]*(\/?)>/y;
const CIERRE = new RegExp(`</(${NOMBRE})[ \\t\\n]*>`, "uy");
const REFERENCIA = new RegExp(`&(#x[0-9a-fA-F]+|#[0-9]+|${NOMBRE});`, "uy");
/** La única forma de DOCTYPE admitida: PUBLIC y sin subconjunto interno. */
const DOCTYPE = /<!DOCTYPE[ \t\n]+svg[ \t\n]+PUBLIC[ \t\n]+(?:"[^"]*"|'[^']*')[ \t\n]+(?:"[^"]*"|'[^']*')[ \t\n]*>/y;
const PROHIBIDO = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/u;
const SOLO_ESPACIOS = /^[ \t\n]*$/;
const PREDEFINIDAS: ReadonlyMap<string, string> = new Map([
  ["lt", "<"],
  ["gt", ">"],
  ["amp", "&"],
  ["quot", '"'],
  ["apos", "'"],
]);

function en(patron: RegExp, texto: string, i: number): RegExpExecArray | null {
  patron.lastIndex = i;
  return patron.exec(texto);
}

function referencia(nombre: string): string {
  if (nombre.startsWith("#")) {
    const codigo = nombre.startsWith("#x") ? Number.parseInt(nombre.slice(2), 16) : Number.parseInt(nombre.slice(1), 10);
    if (codigo > 0x10ffff || PROHIBIDO.test(String.fromCodePoint(codigo))) throw new Rechazo("svg-ilegible");
    return String.fromCodePoint(codigo);
  }
  const valor = PREDEFINIDAS.get(nombre);
  if (valor === undefined) throw new Rechazo("xml-no-soportado");
  return valor;
}

function resolverReferencias(texto: string): string {
  let salida = "";
  let desde = 0;
  for (let i = texto.indexOf("&"); i >= 0; i = texto.indexOf("&", desde)) {
    const m = en(REFERENCIA, texto, i);
    if (!m) throw new Rechazo("svg-ilegible");
    salida += texto.slice(desde, i) + referencia(m[1]);
    desde = i + m[0].length;
  }
  return salida + texto.slice(desde);
}

/** Devuelve la posición siguiente al comentario que empieza en `i`. */
function saltarComentario(texto: string, i: number): number {
  const fin = texto.indexOf("-->", i + 4);
  if (fin < 0) throw new Rechazo("svg-ilegible");
  const cuerpo = texto.slice(i + 4, fin);
  if (cuerpo.includes("--") || cuerpo.endsWith("-")) throw new Rechazo("svg-ilegible");
  return fin + 3;
}

function leer(texto: string, maxElementos: number, maxProfundidad: number): NodoXml {
  if (PROHIBIDO.test(texto)) throw new Rechazo("svg-ilegible");
  let i = 0;
  if (/^<\?xml[ \t\n]/.test(texto)) {
    const fin = texto.indexOf("?>");
    if (fin < 0) throw new Rechazo("svg-ilegible");
    i = fin + 2;
  }

  let raiz: NodoXml | null = null;
  const abiertos: NodoXml[] = [];
  let elementos = 0;
  let conDoctype = false;

  while (i < texto.length) {
    if (texto.startsWith("<!--", i)) {
      i = saltarComentario(texto, i);
    } else if (texto.startsWith("<!", i)) {
      const m = !raiz && !conDoctype ? en(DOCTYPE, texto, i) : null;
      if (!m) throw new Rechazo("xml-no-soportado"); // otro DOCTYPE, <!ENTITY o <![CDATA[
      conDoctype = true;
      i += m[0].length;
    } else if (texto.startsWith("<?", i)) {
      throw new Rechazo("xml-no-soportado");
    } else if (texto.startsWith("</", i)) {
      const m = en(CIERRE, texto, i);
      if (!m || abiertos.pop()?.nombre !== m[1]) throw new Rechazo("svg-ilegible");
      i += m[0].length;
    } else if (texto[i] === "<") {
      const apertura = en(APERTURA, texto, i);
      if (!apertura || (raiz && abiertos.length === 0)) throw new Rechazo("svg-ilegible");
      i += apertura[0].length;
      const atributos = new Map<string, string>();
      for (let m = en(ATRIBUTO, texto, i); m; m = en(ATRIBUTO, texto, i)) {
        if (atributos.has(m[1])) throw new Rechazo("svg-ilegible");
        // Regla de XML: un tabulador o salto de línea literal es un espacio; &#10; sigue siendo un salto.
        atributos.set(m[1], resolverReferencias((m[2] ?? m[3]).replace(/[\t\n]/g, " ")));
        i += m[0].length;
      }
      const fin = en(FIN_APERTURA, texto, i);
      if (!fin) throw new Rechazo("svg-ilegible");
      i += fin[0].length;
      elementos += 1;
      if (elementos > maxElementos) throw new Rechazo("demasiado-grande");
      if (abiertos.length + 1 > maxProfundidad) throw new Rechazo("svg-ilegible");
      const nodo: NodoXml = { nombre: apertura[1], atributos: Object.fromEntries(atributos), hijos: [], texto: "" };
      const padre = abiertos.at(-1);
      if (padre) padre.hijos.push(nodo);
      else raiz = nodo;
      if (fin[1] === "") abiertos.push(nodo);
    } else {
      const siguiente = texto.indexOf("<", i);
      const tramo = texto.slice(i, siguiente < 0 ? texto.length : siguiente);
      i += tramo.length;
      const padre = abiertos.at(-1);
      if (!padre) {
        if (!SOLO_ESPACIOS.test(tramo)) throw new Rechazo("svg-ilegible");
        continue;
      }
      if (tramo.includes("]]>")) throw new Rechazo("svg-ilegible");
      padre.texto += resolverReferencias(tramo);
    }
  }

  if (!raiz || abiertos.length > 0) throw new Rechazo("svg-ilegible");
  return raiz;
}

export function leerXmlAcotado(
  texto: string,
  topes: { maxElementos: number; maxProfundidad: number } = { maxElementos: 20000, maxProfundidad: 64 },
): LecturaXml {
  const limpio = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  try {
    return { ok: true, raiz: leer(limpio, topes.maxElementos, topes.maxProfundidad) };
  } catch (error) {
    if (error instanceof Rechazo) return { ok: false, motivo: error.motivo };
    throw error;
  }
}
