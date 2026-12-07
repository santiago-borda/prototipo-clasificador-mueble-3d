// R4-10 y R4-11 (docs/spec-r4-seccion-de-cortes.md §6.3): lector de XML acotado.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leerXmlAcotado, type NodoXml } from "@/lib/cortes/xml";

const FIXTURES = path.resolve(__dirname, "..", "fixtures");
const SVGS = [
  "csv-ocl/gabinete/diagrama-blanco18.svg",
  "csv-ocl/gabinete/diagrama-canto.svg",
  "cortes/sintetico-placa-1.svg",
  "cortes/sintetico-placa-2.svg",
];

const motivo = (texto: string) => {
  const r = leerXmlAcotado(texto);
  return r.ok ? "ok" : r.motivo;
};

function raiz(texto: string): NodoXml {
  const r = leerXmlAcotado(texto);
  if (!r.ok) throw new Error(`No se leyó: ${r.motivo}`);
  return r.raiz;
}

describe("TR4-10: leerXmlAcotado acepta el subconjunto", () => {
  it("declaración, DOCTYPE PUBLIC, comentarios, BOM y comillas simples o dobles", () => {
    const r = raiz(
      `﻿<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://x/svg11.dtd">\n<!-- c -->\n<svg a='1' b="2"><g id="x"/><text >T</text ></svg>\n<!-- fin -->\n`,
    );
    expect(r).toEqual({
      nombre: "svg",
      atributos: { a: "1", b: "2" },
      texto: "",
      hijos: [
        { nombre: "g", atributos: { id: "x" }, hijos: [], texto: "" },
        { nombre: "text", atributos: {}, hijos: [], texto: "T" },
      ],
    });
  });

  it("resuelve las referencias predefinidas y numéricas, en texto y en atributos", () => {
    const r = raiz(`<svg a="&lt;&gt;&amp;&quot;&apos;&#65;&#x42;">&lt;&amp;&#67;</svg>`);
    expect(r.atributos.a).toBe(`<>&"'AB`);
    expect(r.texto).toBe("<&C");
  });

  it("<script> y atributos on* se leen como cualquier otro", () => {
    const r = raiz(`<svg onload="alert(1)"><script>x()</script></svg>`);
    expect(r.atributos.onload).toBe("alert(1)");
    expect(r.hijos[0]).toMatchObject({ nombre: "script", texto: "x()" });
  });

  it("un atributo __proto__ queda como atributo propio, sin tocar el prototipo", () => {
    const r = raiz(`<svg __proto__="x"/>`);
    expect(Object.keys(r.atributos)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(r.atributos)).toBe(Object.prototype);
  });
});

describe("TR4-10: leerXmlAcotado rechaza lo demás con su motivo", () => {
  it.each([
    ["DOCTYPE con subconjunto interno", `<!DOCTYPE svg [ ]><svg/>`],
    ["DOCTYPE PUBLIC con subconjunto interno", `<!DOCTYPE svg PUBLIC "a" "b" [ <!ENTITY x "y"> ]><svg/>`],
    ["otra forma de DOCTYPE", `<!DOCTYPE svg SYSTEM "a"><svg/>`],
    ["<!ENTITY", `<!ENTITY x "y"><svg/>`],
    ["<!ENTITY dentro de la raíz", `<svg><!ENTITY x "y"></svg>`],
    ["referencia propia en texto", `<svg>&foo;</svg>`],
    ["referencia propia en un atributo", `<svg a="&foo;"/>`],
    ["CDATA", `<svg><![CDATA[x]]></svg>`],
    ["otra instrucción de proceso", `<?php echo 1 ?><svg/>`],
    ["instrucción de proceso dentro de la raíz", `<svg><?php ?></svg>`],
    ["declaración XML que no está al principio", `<svg><?xml version="1.0"?></svg>`],
    ["instrucción de proceso después de la raíz", `<svg/><?x ?>`],
  ])("xml-no-soportado: %s", (_, texto) => {
    expect(motivo(texto)).toBe("xml-no-soportado");
  });

  it.each([
    ["vacío", ""],
    ["no es XML", "hola"],
    ["etiqueta sin cerrar", `<svg><g></svg>`],
    ["raíz sin cerrar", `<svg>`],
    ["cierre que no corresponde", `<svg></g>`],
    ["dos raíces", `<svg/><svg/>`],
    ["texto después de la raíz", `<svg/>x`],
    ["atributo repetido", `<svg a="1" a="2"/>`],
    ["atributo sin comillas", `<svg a=1/>`],
    ["atributo sin valor", `<svg a/>`],
    ["atributos pegados", `<svg a="1"b="2"/>`],
    ["< dentro de un atributo", `<svg a="<"/>`],
    ["& suelto", `<svg>a & b</svg>`],
    ["referencia numérica a un carácter prohibido", `<svg>&#0;</svg>`],
    ["byte nulo", "<svg>\u0000</svg>"],
    ["comentario sin cerrar", `<svg><!-- x</svg>`],
    ["-- dentro de un comentario", `<svg><!-- a -- b --></svg>`],
    ["]]> en el texto", `<svg>]]></svg>`],
  ])("svg-ilegible: %s", (_, texto) => {
    expect(motivo(texto)).toBe("svg-ilegible");
  });

  const anidado = (n: number) => "<g>".repeat(n) + "</g>".repeat(n);

  it("profundidad 64 pasa y 65 es svg-ilegible", () => {
    expect(motivo(anidado(64))).toBe("ok");
    expect(motivo(anidado(65))).toBe("svg-ilegible");
  });

  const conElementos = (n: number) => `<svg>${"<g/>".repeat(n - 1)}</svg>`;

  it("20.000 elementos pasan y 20.001 es demasiado-grande", () => {
    expect(motivo(conElementos(20000))).toBe("ok");
    expect(motivo(conElementos(20001))).toBe("demasiado-grande");
  });

  it("los topes son parámetros", () => {
    expect(leerXmlAcotado(`<svg><g/></svg>`, { maxElementos: 1, maxProfundidad: 64 })).toEqual({ ok: false, motivo: "demasiado-grande" });
  });
});

/** La normalización del §6.3, igual en los dos lados. */
interface Normal {
  nombre: string;
  atributos: Record<string, string>;
  texto: string;
  hijos: Normal[];
}

const delLector = (n: NodoXml): Normal => ({
  nombre: n.nombre,
  atributos: { ...n.atributos },
  texto: n.texto.trim(),
  hijos: n.hijos.map(delLector),
});

const deDom = (e: Element): Normal => ({
  nombre: e.nodeName,
  atributos: Object.fromEntries([...e.attributes].map((a) => [a.name, a.value])),
  texto: [...e.childNodes]
    .filter((c) => c.nodeType === 3)
    .map((c) => c.nodeValue ?? "")
    .join("")
    .trim(),
  hijos: [...e.children].map(deDom),
});

function conDomParser(texto: string): Normal {
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
  return deDom(doc.documentElement);
}

describe("TR4-11: mismo árbol que DOMParser de jsdom", () => {
  it.each(SVGS)("%s", (archivo) => {
    const texto = readFileSync(path.join(FIXTURES, archivo), "utf8");
    expect(delLector(raiz(texto))).toEqual(conDomParser(texto));
  });

  it("caso escrito acá: contenido mixto, comentario en medio del texto, \\r\\n y salto de línea en un atributo", () => {
    const texto = `<svg xmlns="http://www.w3.org/2000/svg" a="uno\r\ndos\ttres\rcuatro" b="x&#10;y">\r\n  antes<g/>medio<!-- c -->fin\r\n  <text>l1\r\nl2\rl3</text>\r\n</svg>`;
    const nuestro = raiz(texto);
    expect(delLector(nuestro)).toEqual(conDomParser(texto));
    expect(nuestro.atributos.a).toBe("uno dos tres cuatro");
    expect(nuestro.atributos.b).toBe("x\ny");
    expect(nuestro.texto.trim()).toBe("antesmediofin");
    expect(nuestro.hijos[1].texto).toBe("l1\nl2\nl3");
  });
});
