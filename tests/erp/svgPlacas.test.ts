// @vitest-environment node
// R4-D (docs/spec-r4-seccion-de-cortes.md §6.1, A-01, A-02, A-09, D-R4-4): lectura de `svgPlacas` en el cuerpo de
// POST /api/trabajos (TR4-01) y apertura del archivo descargado (zip o SVG suelto → lista ordenada de .svg con su
// placaId), que R4-E reusa para servir las placas. Sin red.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsearEnvio, URL_MAX_LARGO } from "@/server/integracion/envio";
import { abrirSvgPlacas, MAX_PLACAS_POR_ENVIO } from "@/server/integracion/svgPlacas";
import { crearZip } from "../../erp-simulado/zip";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const FIXTURE = path.resolve(__dirname, "..", "fixtures", "cortes");
const PLACA_1 = new Uint8Array(readFileSync(path.join(FIXTURE, "sintetico-placa-1.svg")));
const PLACA_2 = new Uint8Array(readFileSync(path.join(FIXTURE, "sintetico-placa-2.svg")));
const URL_BLOB = "https://blob.example/t/42/placas%20del%20envio.zip?exp=1&sig=firma";

const BASE = {
  version: 1,
  envioUuid: "7f6d0000-0000-4000-8000-0000000000aa",
  proyecto: { uuid: "7f6d0000-0000-4000-8000-0000000000bb", codigo: "P-1", nombre: "Proyecto" },
  modelo: { url: "https://blob.example/m.zip", nombre: "m.zip", version: 1, sha256: "a".repeat(64) },
  csv: { url: "https://blob.example/p.csv", nombre: "p.csv", version: 1, sha256: "b".repeat(64) },
};

function svgPlacasDe(svgPlacas: unknown, presente = true) {
  const r = parsearEnvio(presente ? { ...BASE, svgPlacas } : { ...BASE });
  if (!r.ok) throw new Error(r.mensaje);
  return r.envio;
}

describe("TR4-01 (R4-01): parsearEnvio lee svgPlacas según A-01, sin cambiar la lectura de lo demás", () => {
  it("ausente o null → { tipo: ausente }", () => {
    expect(svgPlacasDe(undefined, false).svgPlacas).toEqual({ tipo: "ausente" });
    expect(svgPlacasDe(null).svgPlacas).toEqual({ tipo: "ausente" });
  });

  it("string → url, con el nombre del último segmento de la ruta (sin la query), versión y sha256 null", () => {
    expect(svgPlacasDe(URL_BLOB).svgPlacas).toEqual({ tipo: "url", url: URL_BLOB, nombre: "placas del envio.zip", version: null, sha256: null });
    // Un string que no es una URL también es la forma «url»: lo rechaza después motivoUrlRechazada (url-rechazada).
    expect(svgPlacasDe("no es una url").svgPlacas).toMatchObject({ tipo: "url", url: "no es una url" });
  });

  it("objeto {url, nombre?, version?, sha256?} → url, con el sha256 en minúsculas; sin nombre, el de la URL", () => {
    const sha = "AB".repeat(32);
    expect(svgPlacasDe({ url: URL_BLOB, nombre: "placas.zip", version: 3, sha256: sha }).svgPlacas).toEqual({ tipo: "url", url: URL_BLOB, nombre: "placas.zip", version: 3, sha256: sha.toLowerCase() });
    expect(svgPlacasDe({ url: URL_BLOB }).svgPlacas).toEqual({ tipo: "url", url: URL_BLOB, nombre: "placas del envio.zip", version: null, sha256: null });
    expect(svgPlacasDe({ url: URL_BLOB, nombre: null, version: null, sha256: null }).svgPlacas).toMatchObject({ nombre: "placas del envio.zip", version: null, sha256: null });
  });

  it("sin segmento de ruta utilizable, el nombre es «placas»; un nombre largo se recorta a 200", () => {
    expect(svgPlacasDe("https://blob.example/").svgPlacas).toMatchObject({ nombre: "placas" });
    expect(svgPlacasDe("https://blob.example/%E0%A4%A").svgPlacas).toMatchObject({ nombre: "%E0%A4%A" });
    expect((svgPlacasDe({ url: URL_BLOB, nombre: "n".repeat(250) }).svgPlacas as { nombre: string }).nombre).toHaveLength(200);
  });

  it.each([
    ["número", 42],
    ["booleano", false],
    ["array", [URL_BLOB]],
    ["objeto sin url", { nombre: "placas.zip" }],
    ["objeto con url que no es string", { url: 7 }],
    ["objeto con url vacía", { url: "  " }],
    ["string vacío", ""],
    ["string más largo que URL_MAX_LARGO", "https://b.example/" + "x".repeat(URL_MAX_LARGO)],
    ["versión 0", { url: URL_BLOB, version: 0 }],
    ["versión no entera", { url: URL_BLOB, version: 1.5 }],
    ["sha256 corto", { url: URL_BLOB, sha256: "ab" }],
    ["nombre vacío", { url: URL_BLOB, nombre: "" }],
    ["nombre que no es string", { url: URL_BLOB, nombre: 3 }],
  ])("forma no reconocida (%s) → { tipo: invalido }, y el envío sigue siendo válido", (_caso, valor) => {
    expect(svgPlacasDe(valor).svgPlacas).toEqual({ tipo: "invalido" });
  });

  it("lo demás del envío sale igual con y sin svgPlacas", () => {
    const sinSvg = (e: ReturnType<typeof svgPlacasDe>) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "svgPlacas"));
    const sin = sinSvg(svgPlacasDe(undefined, false));
    expect(Object.keys(sin).sort()).toEqual(["csv", "envioUuid", "modelo", "proyecto"]);
    for (const valor of [null, URL_BLOB, { url: URL_BLOB, sha256: "c".repeat(64) }, 42]) expect(sinSvg(svgPlacasDe(valor))).toEqual(sin);
  });
});

describe("R4-02 (§6.1, A-02, A-09, D-R4-4): abrirSvgPlacas → lista ordenada de .svg con su placaId", () => {
  const opciones = { maxBytes: 1024 * 1024, nombre: "diagrama.svg" };

  it("zip: solo las entradas .svg (sin distinguir mayúsculas), en orden binario de la ruta; placaId = <sha256 del .svg>-<posición>", () => {
    const zip = crearZip([
      { nombre: "b/placa.svg", datos: PLACA_2 },
      { nombre: "LEEME.txt", datos: "x" },
      { nombre: "a/placa.SVG", datos: PLACA_1 },
      { nombre: "B/placa.svg", datos: PLACA_1 },
    ]);
    const r = abrirSvgPlacas(zip, opciones);
    expect(r.ok && r.forma).toBe("zip");
    if (!r.ok) throw new Error(r.motivo);
    expect(r.placas.map((p) => [p.nombre, p.posicion])).toEqual([["B/placa.svg", 1], ["a/placa.SVG", 2], ["b/placa.svg", 3]]);
    expect(r.placas.map((p) => p.placaId)).toEqual([`${sha256(PLACA_1)}-1`, `${sha256(PLACA_1)}-2`, `${sha256(PLACA_2)}-3`]);
    expect(Buffer.from(r.placas[2].datos).equals(Buffer.from(PLACA_2))).toBe(true);
  });

  it("dos entradas con el mismo nombre: se desempata por su orden en el zip (A-26); los mismos bytes son dos placas", () => {
    const otro = new TextEncoder().encode("<svg/>");
    const zip = crearZip([{ nombre: "p.svg", datos: otro }, { nombre: "p.svg", datos: PLACA_1 }]);
    const r = abrirSvgPlacas(zip, opciones);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.placas.map((p) => p.sha256)).toEqual([sha256(otro), sha256(PLACA_1)]);
  });

  it("SVG suelto: con BOM, con <?xml o con <svg; es la posición 1, con el nombre que se le pasa", () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...PLACA_2]);
    for (const bytes of [PLACA_1, bom, new TextEncoder().encode('<svg width="1mm"/>')]) {
      const r = abrirSvgPlacas(bytes, opciones);
      if (!r.ok) throw new Error(r.motivo);
      expect(r.forma).toBe("svg");
      expect(r.placas).toEqual([{ nombre: "diagrama.svg", posicion: 1, sha256: sha256(bytes), placaId: `${sha256(bytes)}-1`, datos: bytes }]);
    }
  });

  it.each([
    ["zip sin ningún .svg", () => crearZip([{ nombre: "a.txt", datos: "x" }]), "sin-svg"],
    ["zip vacío", () => crearZip([]), "sin-svg"],
    ["zip con más de 50 .svg", () => crearZip(Array.from({ length: MAX_PLACAS_POR_ENVIO + 1 }, (_, i) => ({ nombre: `p${i}.svg`, datos: "<svg/>" }))), "demasiadas-placas"],
    ["zip con ..", () => crearZip([{ nombre: "../p.svg", datos: "<svg/>" }]), "ruta-insegura"],
    ["zip cifrado", () => crearZip([{ nombre: "p.svg", datos: "<svg/>", cifrada: true }]), "cifrado"],
    ["zip dañado", () => crearZip([{ nombre: "p.svg", datos: "<svg/>" }]).slice(0, 40), "formato"],
    ["ni zip ni SVG", () => new TextEncoder().encode("hola, no soy un diagrama"), "no-es-svg"],
    ["vacío", () => new Uint8Array(), "no-es-svg"],
    ["SVG suelto con un byte nulo", () => new Uint8Array([...new TextEncoder().encode("<svg>"), 0, ...new TextEncoder().encode("</svg>")]), "no-es-svg"],
  ])("%s → %s", (_caso, bytes, motivo) => {
    expect(abrirSvgPlacas(bytes(), opciones)).toEqual({ ok: false, motivo });
  });

  it("exactamente 50 .svg se aceptan (posiciones 1 a 50, las de leerPlacaId)", () => {
    const zip = crearZip(Array.from({ length: MAX_PLACAS_POR_ENVIO }, (_, i) => ({ nombre: `p${String(i).padStart(2, "0")}.svg`, datos: `<svg id="${i}"/>` })));
    const r = abrirSvgPlacas(zip, opciones);
    expect(r.ok && r.placas.map((p) => p.posicion).at(-1)).toBe(50);
  });

  it("el tope vale para el archivo y para la suma de lo descomprimido (V4): demasiado-grande", () => {
    const zip = crearZip([{ nombre: "p.svg", datos: `<svg>${" ".repeat(5000)}</svg>` }]);
    expect(zip.length).toBeLessThan(500);
    expect(abrirSvgPlacas(zip, { maxBytes: 1000, nombre: "x" })).toEqual({ ok: false, motivo: "demasiado-grande" });
    expect(abrirSvgPlacas(PLACA_1, { maxBytes: 100, nombre: "x" })).toEqual({ ok: false, motivo: "demasiado-grande" });
  });
});
