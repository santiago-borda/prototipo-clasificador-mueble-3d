// R4-09, R4-12 a R4-15 y R4-19 (docs/spec-r4-seccion-de-cortes.md §10): parser de placa.
// Los SVG que se arman en este archivo están ESCRITOS EN LA PRUEBA: no son de OpenCutList ni de Casa Mueble.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALTO_MAX_CANTO_MM,
  corteIdDe,
  esDiagramaCanto,
  leerPlaca,
  leerPlacaId,
  placaIdDe,
  tramosContiguos,
} from "@/lib/cortes/placa";
import type { CortePlaca, LecturaPlaca } from "@/lib/cortes/tipos";

const FIXTURES = path.resolve(__dirname, "..", "fixtures");
const archivo = (nombre: string) => new Uint8Array(readFileSync(path.join(FIXTURES, nombre)));
const GABINETE = "csv-ocl/gabinete/diagrama-blanco18.svg";
const CANTO = "csv-ocl/gabinete/diagrama-canto.svg";
const PLACA_1 = "cortes/sintetico-placa-1.svg";
const PLACA_2 = "cortes/sintetico-placa-2.svg";

type Leida = Extract<LecturaPlaca, { ok: true }>;

function exigir(lectura: LecturaPlaca): Leida {
  if (!lectura.ok) throw new Error(`No se leyó: ${lectura.motivo}`);
  return lectura;
}
const leida = (bytes: Uint8Array) => exigir(leerPlaca(bytes));

/** SVG escrito en la prueba. */
function svg(opciones: { w?: number; h?: number; piezas?: string; cortes?: string | null; raiz?: string; extra?: string } = {}) {
  const { w = 1000, h = 500, cortes = null, raiz = "", extra = "" } = opciones;
  const piezas = opciones.piezas ?? `<rect x="0" y="0" width="100" height="50"/><text x="50" y="25">A</text>`;
  const texto =
    `<svg width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" ${raiz} xmlns="http://www.w3.org/2000/svg">` +
    `<g id="OCL_PART">${piezas}</g>${cortes === null ? "" : `<g id="OCL_CUT">${cortes}</g>`}${extra}</svg>`;
  return new TextEncoder().encode(texto);
}
const linea = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const motivo = (bytes: Uint8Array) => {
  const r = leerPlaca(bytes);
  return r.ok ? "ok" : r.motivo;
};

describe("TR4-09: placaIdDe y leerPlacaId", () => {
  const sha256 = "0123456789abcdef".repeat(4);

  it.each([1, 9, 10, 49, 50])("ida y vuelta en la posición %i", (posicion) => {
    const id = placaIdDe({ sha256, posicion });
    expect(id).toBe(`${sha256}-${posicion}`);
    expect(leerPlacaId(id)).toEqual({ sha256, posicion });
  });

  it.each([
    ["posición 0", `${sha256}-0`],
    ["posición 51", `${sha256}-51`],
    ["posición 01", `${sha256}-01`],
    ["sin posición", sha256],
    ["sin posición con guion", `${sha256}-`],
    ["mayúsculas", `${sha256.toUpperCase()}-1`],
    ["63 caracteres", `${sha256.slice(1)}-1`],
    ["65 caracteres", `a${sha256}-1`],
    ["salto de línea al final", `${sha256}-1\n`],
    ["vacío", ""],
  ])("null: %s", (_, texto) => {
    expect(leerPlacaId(texto)).toBeNull();
  });
});

describe("§5.1: corteIdDe", () => {
  it("vertical, horizontal y oblicua, sin importar el sentido de la línea", () => {
    expect(corteIdDe({ eje: "vertical", x1: 982, y1: 1200, x2: 982, y2: 0 })).toBe("v:982.0:0.0-1200.0");
    expect(corteIdDe({ eje: "horizontal", x1: 982, y1: 552, x2: 0, y2: 552 })).toBe("h:552.0:0.0-982.0");
    expect(corteIdDe({ eje: "oblicua", x1: 30, y1: 5, x2: 10, y2: 40 })).toBe("o:10.0,40.0-30.0,5.0");
    expect(corteIdDe({ eje: "oblicua", x1: 10, y1: 40, x2: 10, y2: 5 })).toBe("o:10.0,5.0-10.0,40.0");
  });

  it("usa el medio de la coordenada fija y nunca escribe -0.0", () => {
    expect(corteIdDe({ eje: "vertical", x1: 7, y1: -0.01, x2: 7.1, y2: 100 })).toBe("v:7.0:0.0-100.0");
  });
});

const porId = (cortes: CortePlaca[]) => Object.fromEntries(cortes.map((c) => [c.corteId, c.nivel]));

describe("TR4-12: el gabinete (SVG de OpenCutList 7.1.0 del equipo)", () => {
  const placa = leida(archivo(GABINETE));

  it("2800 × 2070, 4 piezas con letras A, B, C, C", () => {
    expect([placa.anchoMm, placa.altoMm]).toEqual([2800, 2070]);
    expect(placa.piezas.map((p) => p.letra)).toEqual(["A", "B", "C", "C"]);
    expect(placa.piezas.map((p) => p.indice)).toEqual([0, 1, 2, 3]);
    expect(placa.piezasIlegibles).toBe(0);
    const [a] = placa.piezas;
    expect([a.x, a.y, a.ancho, a.alto].map((n) => Number(n.toFixed(2)))).toEqual([10, 10, 799.56, 399.56]);
  });

  it("10 cortes que suman 11,317 m ± 0,001, con niveles 3 / 4 / 3", () => {
    const cortes = placa.cortes!;
    expect(cortes).toHaveLength(10);
    expect(placa.cortesUnificados).toBe(0);
    const metros = cortes.reduce((s, c) => s + c.largoMm, 0) / 1000;
    expect(Math.abs(metros - 11.317)).toBeLessThanOrEqual(0.001);
    expect([1, 2, 3].map((n) => cortes.filter((c) => c.nivel === n).length)).toEqual([3, 4, 3]);
  });

  it("los corteId y niveles, uno por uno (los de §5.3)", () => {
    expect(porId(placa.cortes!)).toEqual({
      "v:7.0:0.0-2070.0": 1,
      "h:7.0:10.0-2800.0": 1,
      "v:809.5:10.0-2070.0": 1,
      "h:409.5:10.0-809.5": 2,
      "h:812.2:10.0-809.5": 2,
      "h:1214.9:10.0-809.5": 2,
      "h:1617.6:10.0-809.5": 2,
      "v:709.7:815.2-1214.9": 3,
      "v:709.7:1217.9-1617.6": 3,
      "v:773.7:412.5-812.2": 3,
    });
  });
});

describe("TR4-12: el diagrama de canto del gabinete (A-27)", () => {
  const canto = leida(archivo(CANTO));

  it("75000 × 22, 10 piezas <rect> con su letra y sin cortes", () => {
    expect([canto.anchoMm, canto.altoMm]).toEqual([75000, 22]);
    expect(canto.piezas.map((p) => p.letra)).toEqual(["A", "B", "C", "D", "D", "E", "E", "F", "G", "H"]);
    expect(canto.cortes).toBeNull();
    expect(canto.cortesUnificados).toBe(0);
  });

  it("esDiagramaCanto: true en el canto, false en el gabinete", () => {
    expect(ALTO_MAX_CANTO_MM).toBe(100);
    expect(esDiagramaCanto(canto)).toBe(true);
    expect(esDiagramaCanto(leida(archivo(GABINETE)))).toBe(false);
  });

  it("escritos en la prueba: true con alto 100; false con alto 100,1 o con OCL_CUT", () => {
    expect(esDiagramaCanto(leida(svg({ h: 100 })))).toBe(true);
    expect(esDiagramaCanto(leida(svg({ h: 100.1 })))).toBe(false);
    expect(esDiagramaCanto(leida(svg({ h: 22, cortes: linea(0, 11, 1000, 11) })))).toBe(false);
    expect(esDiagramaCanto(leida(svg({ h: 22, cortes: "" })))).toBe(false); // OCL_CUT vacío: lo trae
  });
});

const cajas = (placa: Leida) => placa.piezas.map((p) => [p.letra, p.x, p.y, p.ancho, p.alto]);

describe("TR4-13: el fixture sintético (tablas del §9)", () => {
  it("placa 1: <g> con <path> y <text>", () => {
    const placa = leida(archivo(PLACA_1));
    expect([placa.anchoMm, placa.altoMm]).toEqual([2000, 1200]);
    expect(cajas(placa)).toEqual([
      ["A", 0, 0, 980, 550],
      ["B", 0, 554, 600, 300],
      ["C", 604, 554, 300, 300],
      ["D", 984, 0, 500, 400],
    ]);
    expect(porId(placa.cortes!)).toEqual({
      "v:982.0:0.0-1200.0": 1,
      "h:552.0:0.0-982.0": 2,
      "h:856.0:0.0-982.0": 2,
      "h:402.0:982.0-2000.0": 2,
      "v:602.0:552.0-856.0": 3,
      "v:906.0:552.0-856.0": 3,
      "v:1486.0:0.0-402.0": 3,
    });
  });

  it("placa 2: <rect> y <text> hermanos, con la letra repetida", () => {
    const placa = leida(archivo(PLACA_2));
    expect([placa.anchoMm, placa.altoMm]).toEqual([1000, 500]);
    expect(cajas(placa)).toEqual([
      ["A", 0, 0, 404, 36],
      ["A", 0, 40, 404, 36],
    ]);
    expect(porId(placa.cortes!)).toEqual({
      "h:38.0:0.0-406.0": 3,
      "h:78.0:0.0-1000.0": 1,
      "v:406.0:0.0-78.0": 2,
    });
  });

  it("los niveles no dependen del orden de las líneas en el documento", () => {
    const texto = readFileSync(path.join(FIXTURES, PLACA_1), "utf8");
    const lineas = texto.match(/ *<line [^>]*\/>\r?\n/g)!;
    const alReves = texto.replace(lineas.join(""), [...lineas].reverse().join(""));
    expect(alReves).not.toBe(texto);
    expect(porId(leida(new TextEncoder().encode(alReves)).cortes!)).toEqual(porId(leida(archivo(PLACA_1)).cortes!));
  });
});

describe("TR4-14: rechazos y casos límite (SVG escritos en la prueba)", () => {
  const crudo = (texto: string) => new TextEncoder().encode(texto);

  it.each([
    ["viewBox distinto de width y height", `<svg width="1000mm" height="500mm" viewBox="0 0 500 250"><g id="OCL_PART"/></svg>`],
    ["viewBox que no empieza en 0 0", `<svg width="1000mm" height="500mm" viewBox="1 0 1000 500"><g id="OCL_PART"/></svg>`],
    ["sin unidad mm", `<svg width="1000" height="500" viewBox="0 0 1000 500"><g id="OCL_PART"/></svg>`],
    ["en pulgadas", `<svg width="10in" height="5in" viewBox="0 0 10 5"><g id="OCL_PART"/></svg>`],
    ["sin viewBox", `<svg width="1000mm" height="500mm"><g id="OCL_PART"/></svg>`],
  ])("escala-no-soportada: %s", (_, texto) => {
    expect(motivo(crudo(texto))).toBe("escala-no-soportada");
  });

  const marco = (cuerpo: string) => crudo(`<svg width="10mm" height="10mm" viewBox="0 0 10 10">${cuerpo}</svg>`);

  it.each([
    ["sin grupo de piezas", `<g id="otra"/>`],
    ["solo OCL_PART___A (no se busca por prefijo)", `<g id="OCL_PART___A"><rect x="0" y="0" width="1" height="1"/></g>`],
    ["OCL_PART que no es hijo directo de <svg>", `<g id="capa"><g id="OCL_PART"/></g>`],
  ])("sin-piezas: %s", (_, cuerpo) => {
    expect(motivo(marco(cuerpo))).toBe("sin-piezas");
  });

  it.each([
    ["en la raíz", svg({ raiz: `transform="scale(2)"` })],
    ["en una pieza", svg({ piezas: `<rect x="0" y="0" width="1" height="1" transform="rotate(1)"/>` })],
    ["en una línea de corte", svg({ cortes: `<line x1="0" y1="1" x2="9" y2="1" transform="translate(1)"/>` })],
  ])("transform-no-soportado: %s", (_, bytes) => {
    expect(motivo(bytes)).toBe("transform-no-soportado");
  });

  it("transform en el grupo de piezas", () => {
    expect(motivo(marco(`<g id="OCL_PART" transform="scale(2)"/>`))).toBe("transform-no-soportado");
  });

  it("curvas, comandos relativos o un rect sin medidas: pieza ilegible, se cuenta y no se dibuja", () => {
    const placa = leida(
      svg({
        piezas:
          `<path d="M 0,0 C 1,1 2,2 3,3 Z"/><path d="m 0,0 l 10,0 l 0,10 z"/><path d="M 0,0 L 10,0 L 10,Z"/>` +
          `<rect x="0" y="0" width="10"/><rect x="" y="0" width="10" height="10"/><path/>` +
          `<path d="M 0,0 H 20 V 10 H 0 Z"/><text x="5" y="5">A</text>`,
      }),
    );
    expect(placa.piezasIlegibles).toBe(6);
    expect(cajas(placa)).toEqual([["A", 0, 0, 20, 10]]);
    expect(placa.piezas[0].indice).toBe(0);
  });

  it("la letra es el único <text> no vacío de la caja; con cero o dos, null; con <tspan> también se lee", () => {
    const rect = (x: number) => `<rect x="${x}" y="0" width="100" height="50"/>`;
    const placa = leida(
      svg({
        piezas:
          rect(0) + rect(200) + rect(400) +
          `<text x="250" y="25">A</text><text x="260" y="25">B</text><text x="50" y="25">  </text>` +
          `<text x="450" y="25"><tspan>C</tspan></text>`,
      }),
    );
    expect(placa.piezas.map((p) => p.letra)).toEqual([null, null, "C"]);
  });

  it("un path con cientos de miles de puntos, dentro del tope de bytes, se lee sin desbordar la pila", () => {
    const placa = leida(svg({ piezas: `<path d="M 0,0 L 9,0 L 9,9 ${"L 1,1 ".repeat(300000)}Z"/>` }));
    expect(cajas(placa)).toEqual([[null, 0, 0, 9, 9]]);
  });

  it("sin OCL_CUT: cortes null", () => {
    expect(leida(svg({ cortes: null })).cortes).toBeNull();
  });

  it("una línea de corte sin coordenadas legibles vuelve ilegible la placa (no se pierde un corte en silencio)", () => {
    expect(motivo(svg({ cortes: `<line x1="0" y1="1" x2="9"/>` }))).toBe("svg-ilegible");
  });

  it("raíz que no es <svg>, XML roto o bytes que no son UTF-8: svg-ilegible", () => {
    expect(motivo(crudo(`<html/>`))).toBe("svg-ilegible");
    expect(motivo(crudo(`<svg>`))).toBe("svg-ilegible");
    expect(motivo(new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0xff, 0x2f, 0x3e]))).toBe("svg-ilegible");
  });

  it("motivos del lector de XML: xml-no-soportado y demasiado-grande (elementos y bytes)", () => {
    expect(motivo(crudo(`<!DOCTYPE svg [ ]><svg/>`))).toBe("xml-no-soportado");
    expect(motivo(svg({ extra: "<g/>".repeat(20000) }))).toBe("demasiado-grande");
    expect(motivo(svg({ extra: " ".repeat(2 * 1024 * 1024) }))).toBe("demasiado-grande");
  });

  it("todo rechazo trae un mensaje", () => {
    const r = leerPlaca(crudo("hola"));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.mensaje.length > 0).toBe(true);
  });
});

describe("§5.2: niveles", () => {
  it("una oblicua y un corte sin apoyo quedan en null", () => {
    const placa = leida(svg({ cortes: linea(0, 0, 100, 100) + linea(200, 200, 300, 200) }));
    expect(placa.cortes!.map((c) => [c.eje, c.nivel])).toEqual([
      ["oblicua", null],
      ["horizontal", null],
    ]);
  });
});

describe("TR4-15: líneas repetidas", () => {
  it("se unifican en un corte y se cuentan; el sentido no importa", () => {
    const placa = leida(svg({ cortes: linea(0, 100, 1000, 100) + linea(1000, 100, 0, 100) + linea(0, 100.02, 1000, 100.02) + linea(0, 200, 1000, 200) }));
    expect(placa.cortes!.map((c) => c.corteId)).toEqual(["h:100.0:0.0-1000.0", "h:200.0:0.0-1000.0"]);
    expect(placa.cortesUnificados).toBe(2);
  });

  it("dos tramos colineales distintos no se unifican", () => {
    const placa = leida(svg({ cortes: linea(0, 100, 400, 100) + linea(400, 100, 1000, 100) }));
    expect(placa.cortes).toHaveLength(2);
  });
});

describe("TR4-19: tramosContiguos (A-24)", () => {
  const cortesDe = (bytes: Uint8Array) => leida(bytes).cortes!;
  const pares = (lineas: string, tol = 0.1) => tramosContiguos(cortesDe(svg({ cortes: lineas })), tol);

  it("gabinete: ninguno, tampoco con 3,5 mm (una horizontal pasa por la unión)", () => {
    const cortes = cortesDe(archivo(GABINETE));
    expect(cortes.filter((c) => c.corteId.startsWith("v:709.7:"))).toHaveLength(2);
    expect(tramosContiguos(cortes, 0.1)).toEqual([]);
    expect(tramosContiguos(cortes, 3.5)).toEqual([]);
  });

  it("fixture sintético: ninguno", () => {
    expect(tramosContiguos(cortesDe(archivo(PLACA_1)), 0.1)).toEqual([]);
    expect(tramosContiguos(cortesDe(archivo(PLACA_2)), 0.1)).toEqual([]);
  });

  it("dos tramos que se tocan: un par", () => {
    expect(pares(linea(400, 100, 1000, 100) + linea(0, 100, 400, 100))).toEqual([["h:100.0:0.0-400.0", "h:100.0:400.0-1000.0"]]);
  });

  it("superpuestos: un par", () => {
    expect(pares(linea(50, 0, 50, 300) + linea(50, 200, 50, 500))).toEqual([["v:50.0:0.0-300.0", "v:50.0:200.0-500.0"]]);
  });

  it("se tocan y un corte perpendicular pasa de lado a lado por la unión: ninguno", () => {
    expect(pares(linea(0, 100, 400, 100) + linea(400, 100, 1000, 100) + linea(400, 0, 400, 500))).toEqual([]);
  });

  it("un perpendicular que solo termina en la unión no la separa", () => {
    expect(pares(linea(0, 100, 400, 100) + linea(400, 100, 1000, 100) + linea(400, 0, 400, 100))).toHaveLength(1);
  });

  it("separados, o paralelos que no son colineales: ninguno", () => {
    expect(pares(linea(0, 100, 400, 100) + linea(403, 100, 1000, 100))).toEqual([]);
    expect(pares(linea(0, 100, 400, 100) + linea(400, 103, 1000, 103))).toEqual([]);
  });

  it("no cambia los cortes que recibe", () => {
    const cortes = cortesDe(svg({ cortes: linea(400, 100, 1000, 100) + linea(0, 100, 400, 100) }));
    const antes = structuredClone(cortes);
    tramosContiguos(cortes, 0.1);
    expect(cortes).toEqual(antes);
  });
});
