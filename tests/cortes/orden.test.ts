// R4-20 a R4-24 (docs/spec-r4-seccion-de-cortes.md §5.3): orden propuesto. No es un orden de corte confirmado.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { plegarEventos, siguienteCorte } from "@/lib/cortes/estado";
import { ORDEN_VERSION, ordenarCortes, ordenPorNiveles } from "@/lib/cortes/orden";
import type { CortePlaca, EstrategiaOrden, EventoCorte } from "@/lib/cortes/tipos";
import { corte, GABINETE, P1, P2, PLACA_1, PLACA_2 } from "./datos";

/** Permutaciones deterministas (generador lineal con semilla), para que una falla se pueda repetir. */
function permutar<T>(lista: readonly T[], semilla: number): T[] {
  const salida = [...lista];
  let estado = semilla;
  for (let i = salida.length - 1; i > 0; i -= 1) {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    const j = Math.floor((estado / 2147483648) * (i + 1));
    [salida[i], salida[j]] = [salida[j], salida[i]];
  }
  return salida;
}

describe("TR4-20: por nivel y sin criterio de dirección (D-R4-1)", () => {
  it("placa 1 del §9", () => {
    expect(ordenarCortes(PLACA_1.cortes)).toEqual([P1.V1, P1.H3, P1.H1, P1.H2, P1.V2, P1.V3, P1.V4]);
  });

  it("placa 2 del §9", () => {
    expect(ordenarCortes(PLACA_2.cortes)).toEqual([P2.H2, P2.V1, P2.H1]);
  });

  it("gabinete: el orden que escribe el §5.3, leído del documento", () => {
    const spec = readFileSync(path.resolve(__dirname, "..", "..", "docs", "spec-r4-seccion-de-cortes.md"), "utf8");
    const parrafo = /^Gabinete \(el único dato que distingue.*$/m.exec(spec)?.[0] ?? "";
    const deLaSpec = [...parrafo.matchAll(/`([vh]:[0-9.:-]+)`/g)].map((m) => m[1]);
    expect(deLaSpec).toHaveLength(10);
    expect(ordenarCortes(GABINETE)).toEqual(deLaSpec);
  });

  it("gabinete: la horizontal h:7.0 va antes que la vertical v:809.5", () => {
    const orden = ordenarCortes(GABINETE);
    expect(orden.indexOf("h:7.0:10.0-2800.0")).toBeLessThan(orden.indexOf("v:809.5:10.0-2070.0"));
  });

  it("con la placa 1 traspuesta (x ↔ y), el orden es el traspuesto", () => {
    const trasponer = (id: string) => (id.startsWith("v:") ? "h:" : "v:") + id.slice(2);
    const traspuesta = PLACA_1.cortes.map((c) => corte(trasponer(c.corteId), [c.y1, c.x1, c.y2, c.x2], c.nivel));
    expect(traspuesta.map((c) => c.eje)).not.toEqual(PLACA_1.cortes.map((c) => c.eje));
    expect(ordenarCortes(traspuesta)).toEqual(ordenarCortes(PLACA_1.cortes).map(trasponer));
  });
});

describe("§5.3: las claves, una por una", () => {
  it("sin nivel va al final, aunque su coordenada sea menor", () => {
    const cortes = [corte("sin", [1, 0, 1, 10], null), corte("tres", [900, 0, 900, 10], 3)];
    expect(ordenarCortes(cortes)).toEqual(["tres", "sin"]);
  });

  it("una oblicua usa el extremo menor por (x, y): xa como coordenada fija e ya como inicio", () => {
    const cortes = [
      corte("vertical-x20", [20, 0, 20, 10], null),
      corte("oblicua-xa10", [50, 0, 10, 40], null),
      corte("oblicua-xa20-ya5", [30, 0, 20, 5], null),
    ];
    expect(ordenarCortes(cortes)).toEqual(["oblicua-xa10", "vertical-x20", "oblicua-xa20-ya5"]);
  });

  it("con todo lo demás igual decide el corteId en orden binario (no por idioma)", () => {
    const cortes = [corte("b", [5, 0, 5, 10], 1), corte("a", [5, 0, 5, 20], 1), corte("B", [5, 0, 5, 30], 1)];
    expect(ordenarCortes(cortes)).toEqual(["B", "a", "b"]);
  });
});

describe("TR4-21: determinista", () => {
  it.each([
    ["gabinete", GABINETE],
    ["placa 1", PLACA_1.cortes],
  ])("%s: 20 permutaciones de la entrada dan la misma salida", (_, cortes: CortePlaca[]) => {
    const esperado = ordenarCortes(cortes);
    const permutaciones = Array.from({ length: 20 }, (__, i) => permutar(cortes, i + 1));
    expect(new Set(permutaciones.map((p) => p.map((c) => c.corteId).join())).size).toBeGreaterThan(10);
    for (const permutacion of permutaciones) expect(ordenarCortes(permutacion)).toEqual(esperado);
  });
});

describe("TR4-22: todos los corteId, sin repetir", () => {
  it.each([
    ["gabinete", GABINETE],
    ["placa 1", PLACA_1.cortes],
    ["placa 2", PLACA_2.cortes],
    ["sin cortes", []],
  ])("%s", (_, cortes: CortePlaca[]) => {
    const orden = ordenarCortes(cortes);
    expect([...orden].sort()).toEqual(cortes.map((c) => c.corteId).sort());
  });

  it("un corte que llega dos veces sale una sola", () => {
    expect(ordenarCortes([...PLACA_2.cortes, PLACA_2.cortes[0]])).toEqual([P2.H2, P2.V1, P2.H1]);
  });

  it("no cambia la lista que recibe", () => {
    const entrada = [...GABINETE].reverse();
    const antes = structuredClone(entrada);
    ordenarCortes(entrada);
    expect(entrada).toEqual(antes);
  });
});

describe("TR4-23: un solo lugar y con versión", () => {
  it("ordenarCortes es ordenPorNiveles, versión orden-propuesto/1", () => {
    expect(ordenarCortes).toBe(ordenPorNiveles);
    expect(ORDEN_VERSION).toBe("orden-propuesto/1");
  });
});

describe("TR4-24: cambiar la estrategia no cambia los corteId ni el estado", () => {
  const inversa: EstrategiaOrden = (cortes) => ordenPorNiveles(cortes).reverse();
  const evento = (seq: number, corteId: string): EventoCorte => ({
    placa: { sha256: "a".repeat(64), posicion: 1 },
    seq,
    tipo: "hecho",
    corteId,
    erpUsuario: "u",
    nombre: null,
    en: "2026-12-07T10:00:00.000Z",
  });

  it("mismos corteId en otro orden; las marcas siguen valiendo y solo cambia la sugerencia", () => {
    const antes = structuredClone(PLACA_1.cortes);
    const vigente = ordenarCortes(PLACA_1.cortes);
    const otro = inversa(PLACA_1.cortes);
    expect(otro).not.toEqual(vigente);
    expect([...otro].sort()).toEqual([...vigente].sort());
    expect(PLACA_1.cortes).toEqual(antes);

    const estado = plegarEventos([evento(1, P1.V1), evento(2, P1.H1)]);
    expect(Object.keys(estado.hechos)).toEqual([P1.V1, P1.H1]);
    expect(Object.keys(estado.hechos).every((id) => otro.includes(id))).toBe(true);
    expect(siguienteCorte(vigente, estado)).toBe(P1.H3);
    expect(siguienteCorte(otro, estado)).toBe(P1.V4);
  });
});
