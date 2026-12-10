// R4-16 y R4-17 (docs/spec-r4-seccion-de-cortes.md §10): códigos de las piezas de una placa y qrId de su ficha.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { asignarCodigos, codigosDelListado, filasParaPlaca, qrIdErp } from "@/lib/cortes/codigos";
import { leerPlaca } from "@/lib/cortes/placa";
import type { FilaParaPlaca, LecturaPlaca, PiezaPlaca } from "@/lib/cortes/tipos";
import { leerCsvDelEnvio, type PiezaDelListado } from "@/lib/csv-ocl/envio";
import { defDesdeListadoErp } from "@/lib/erp/defErp";
import type { FurnitureModel } from "@/model/types";

const FIXTURES = path.resolve(__dirname, "..", "fixtures");
const archivo = (nombre: string) => new Uint8Array(readFileSync(path.join(FIXTURES, nombre)));
const TRABAJO = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";

type Leida = Extract<LecturaPlaca, { ok: true }>;

function placa(nombre: string): Leida {
  const r = leerPlaca(archivo(nombre));
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

function listado(nombre: string) {
  const r = leerCsvDelEnvio(archivo(nombre));
  if (!r.ok) throw new Error(r.mensaje);
  return r.listado;
}

const SINTETICO = listado("cortes/sintetico-listado.csv");
const FILAS = filasParaPlaca(SINTETICO.pieces);

/** Placa escrita en la prueba. */
const escrita = (...piezas: [letra: string | null, ancho: number, alto: number][]): Leida => ({
  ok: true,
  anchoMm: 2000,
  altoMm: 1200,
  piezas: piezas.map(([letra, ancho, alto], indice): PiezaPlaca => ({ indice, letra, x: 0, y: indice * 600, ancho, alto })),
  piezasIlegibles: 0,
  cortes: [],
  cortesUnificados: 0,
});

const fila = (letra: string, codigo: string, material: string, l: number, a: number): FilaParaPlaca => ({
  letra,
  codigo,
  nombre: codigo,
  material,
  medidasLA: [l, a],
  cantidad: 1,
});

describe("filasParaPlaca", () => {
  it("crudas del CSV; si faltan, las finales", () => {
    const gabinete = listado("csv-ocl/gabinete/gabinete-prueba-canto.csv");
    expect(filasParaPlaca(gabinete.pieces).find((f) => f.codigo === "0001-01-M01-C03")).toEqual({
      letra: "A",
      codigo: "0001-01-M01-C03",
      nombre: "",
      material: "Blanco 18",
      medidasLA: [799.6, 399.6],
      cantidad: 1,
    });
    const sinCrudas = gabinete.pieces.map((p) => ({ ...p, rawLA: null }));
    expect(filasParaPlaca(sinCrudas).find((f) => f.codigo === "0001-01-M01-C03")?.medidasLA).toEqual([800, 400]);
  });
});

describe("TR4-16: asignarCodigos infiere el material (A-04)", () => {
  const codigos = (r: ReturnType<typeof asignarCodigos>) => r.piezas.map((p) => p.codigo);

  it("fixture, placa 1: Blanco Nature 18", () => {
    const r = asignarCodigos(placa("cortes/sintetico-placa-1.svg"), FILAS, 0.1);
    expect(r.material).toBe("Blanco Nature 18");
    expect(codigos(r)).toEqual(["0001-01-M01-C01", "9999-01-M01-C90", "9999-01-M01-C91", "9999-01-M01-C92"]);
    expect(r.piezas.every((p) => !p.rotada)).toBe(true);
    expect(r.avisos).toEqual([]);
  });

  it("fixture, placa 2: SINTÉTICO 18", () => {
    const r = asignarCodigos(placa("cortes/sintetico-placa-2.svg"), FILAS, 0.1);
    expect(r.material).toBe("SINTÉTICO 18");
    expect(codigos(r)).toEqual(["0001-01-M01-C07", "0001-01-M01-C07"]);
    expect(r.avisos).toEqual([]);
  });

  it("gabinete: Blanco 18 (la letra A existe también en Blanco 3 mm)", () => {
    const filas = filasParaPlaca(listado("csv-ocl/gabinete/gabinete-prueba-canto.csv").pieces);
    const r = asignarCodigos(placa("csv-ocl/gabinete/diagrama-blanco18.svg"), filas, 0.1);
    expect(r.material).toBe("Blanco 18");
    expect(codigos(r)).toEqual(["0001-01-M01-C03", "0001-01-M01-C02", "0001-01-M01-C01", "0001-01-M01-C01"]);
    expect(r.avisos).toEqual([]);
  });

  it("conserva los datos de cada pieza", () => {
    const leida = placa("cortes/sintetico-placa-1.svg");
    const r = asignarCodigos(leida, FILAS, 0.1);
    expect(r.piezas.map((p) => ({ indice: p.indice, letra: p.letra, x: p.x, y: p.y, ancho: p.ancho, alto: p.alto }))).toEqual(leida.piezas);
  });

  it("pieza girada: rotada; una cuadrada no se da por girada", () => {
    const r = asignarCodigos(escrita(["A", 550, 980], ["C", 300, 300]), FILAS, 0.1);
    expect(r.material).toBe("Blanco Nature 18");
    expect(r.piezas.map((p) => p.rotada)).toEqual([true, false]);
  });

  it("tolerancia de 0,1 mm inclusive", () => {
    expect(asignarCodigos(escrita(["A", 980.1, 549.9]), FILAS, 0.1).material).toBe("Blanco Nature 18");
    expect(asignarCodigos(escrita(["A", 980.2, 550]), FILAS, 0.1).material).toBeNull();
  });

  it.each([
    ["letra sin fila", escrita(["A", 980, 550], ["Z", 10, 10])],
    ["medida que no coincide", escrita(["A", 981, 550])],
    ["ninguna pieza con letra", escrita([null, 980, 550])],
    ["sin piezas", escrita()],
  ])("material null y aviso: %s", (_, lectura) => {
    const r = asignarCodigos(lectura, FILAS, 0.1);
    expect(r.material).toBeNull();
    expect(r.piezas.map((p) => [p.codigo, p.rotada])).toEqual(lectura.piezas.map(() => [null, false]));
    expect(r.avisos.length).toBeGreaterThan(0);
  });

  it("dos materiales posibles: material null y aviso que los nombra", () => {
    const filas = [fila("A", "9999-01-M01-C01", "Uno", 100, 50), fila("A", "9999-01-M01-C02", "Dos", 100, 50)];
    const r = asignarCodigos(escrita(["A", 100, 50]), filas, 0.1);
    expect(r.material).toBeNull();
    expect(codigos(r)).toEqual([null]);
    expect(r.avisos.join(" ")).toMatch(/Dos.*Uno/);
  });

  it("una pieza sin letra no impide inferir el material, queda sin código y se avisa", () => {
    const r = asignarCodigos(escrita(["A", 980, 550], [null, 10, 10]), FILAS, 0.1);
    expect(r.material).toBe("Blanco Nature 18");
    expect(codigos(r)).toEqual(["0001-01-M01-C01", null]);
    expect(r.avisos).toHaveLength(1);
  });

  it("dos códigos con la misma letra y medida en el material: la pieza queda sin código, con aviso", () => {
    const filas = [fila("A", "9999-01-M01-C01", "Uno", 100, 50), fila("A", "9999-01-M01-C02", "Uno", 100, 50)];
    const r = asignarCodigos(escrita(["A", 100, 50]), filas, 0.1);
    expect(r.material).toBe("Uno");
    expect(codigos(r)).toEqual([null]);
    expect(r.avisos).toHaveLength(1);
  });

  it("un CSV sin la columna No. (letra vacía) no asigna nada", () => {
    const r = asignarCodigos(escrita(["A", 100, 50]), [fila("", "9999-01-M01-C01", "Uno", 100, 50)], 0.1);
    expect(r.material).toBeNull();
  });
});

describe("TR4-17: qrIdErp da el mismo qrId que defDesdeListadoErp", () => {
  const MODELO = { parts: [] } as unknown as FurnitureModel;
  const delVisor = (piezas: PiezaDelListado[]) =>
    new Map(
      defDesdeListadoErp(MODELO, { piezas }, { trabajoUuid: TRABAJO, nombre: "x" }).pieceTypes.map((p) => [p.code, p.qrId]),
    );
  const pieza = (codigo: string): PiezaDelListado => ({ ...SINTETICO.piezas[0], codigo });

  it("con todos los códigos del fixture", () => {
    const visor = delVisor(SINTETICO.piezas);
    const todos = SINTETICO.piezas.map((p) => p.codigo);
    expect(todos).toHaveLength(5);
    for (const codigo of todos) expect(qrIdErp(TRABAJO, codigo, todos)).toBe(visor.get(codigo));
    expect(qrIdErp(TRABAJO, "0001-01-M01-C01", todos)).toBe("erp-0f1e2d3c4b5a-c01");
  });

  it("dos códigos que terminan igual en la misma placa: los dos usan el código completo", () => {
    const todos = ["0001-01-M01-C01", "9999-01-M01-C01"];
    const visor = delVisor(todos.map(pieza));
    expect(todos.map((c) => qrIdErp(TRABAJO, c, todos))).toEqual([
      "erp-0f1e2d3c4b5a-0001-01-m01-c01",
      "erp-0f1e2d3c4b5a-9999-01-m01-c01",
    ]);
    for (const codigo of todos) expect(qrIdErp(TRABAJO, codigo, todos)).toBe(visor.get(codigo));
  });

  it("el repetido está solo en la placa 2: manda el listado entero, no los códigos de la placa", () => {
    const deLaPlaca1 = ["0001-01-M01-C01", "9999-01-M01-C90"];
    const deLaPlaca2 = ["9999-01-M01-C01"];
    const todos = [...deLaPlaca1, ...deLaPlaca2];
    const visor = delVisor(todos.map(pieza));
    expect(qrIdErp(TRABAJO, "0001-01-M01-C01", todos)).toBe(visor.get("0001-01-M01-C01"));
    expect(qrIdErp(TRABAJO, "9999-01-M01-C01", todos)).toBe(visor.get("9999-01-M01-C01"));
    expect(qrIdErp(TRABAJO, "0001-01-M01-C01", todos)).toBe("erp-0f1e2d3c4b5a-0001-01-m01-c01");
    expect(qrIdErp(TRABAJO, "0001-01-M01-C01", deLaPlaca1)).not.toBe(visor.get("0001-01-M01-C01"));
  });
});

describe("TR4-17: codigosDelListado es el arreglo que defErp.ts le pasa a qrIdErp (decisión del equipo, R4-E)", () => {
  it("todos los códigos del listado, en orden binario, sin importar el orden de las filas", () => {
    const alReves = [...SINTETICO.piezas].reverse();
    expect(codigosDelListado(alReves)).toEqual(["0001-01-M01-C01", "0001-01-M01-C07", "9999-01-M01-C90", "9999-01-M01-C91", "9999-01-M01-C92"]);
    expect(alReves[0].codigo).toBe("9999-01-M01-C92"); // no reordena la entrada
  });
});
