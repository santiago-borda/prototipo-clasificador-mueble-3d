// R4-25 y R4-26 (docs/spec-r4-seccion-de-cortes.md §5.4): pieza ↔ cortes y estado de los checks.

import { describe, expect, it } from "vitest";
import {
  cortesDeBorde,
  cortesDePieza,
  objetivoDeshacer,
  piezasCortadas,
  plegarEventos,
  SecuenciaDeEventosInvalidaError,
  siguienteCorte,
} from "@/lib/cortes/estado";
import { ordenarCortes } from "@/lib/cortes/orden";
import { PARAMETROS_POR_DEFECTO } from "@/lib/cortes/tipos";
import type { CortePlaca, EventoCorte, PiezaPlaca, RefPlaca, TipoEvento } from "@/lib/cortes/tipos";
import { corte, GABINETE, MEDIDAS_GABINETE, P1, P2, PIEZAS_GABINETE, PLACA_1, PLACA_2 } from "./datos";

const TOL = 3.5;
const REF: RefPlaca = { sha256: "a".repeat(64), posicion: 1 };
const hora = (seq: number) => `2026-12-07T10:00:${String(seq).padStart(2, "0")}.000Z`;

type Paso = [tipo: TipoEvento, corteId: string | null, quien?: string];

/** Eventos de una placa, con seq 1, 2, 3… */
const eventos = (...pasos: Paso[]): EventoCorte[] =>
  pasos.map(([tipo, corteId, quien = "Ana"], i) => ({
    placa: { ...REF },
    seq: i + 1,
    tipo,
    corteId,
    erpUsuario: `sub-${quien}`,
    nombre: quien,
    en: hora(i + 1),
  }));

const marca = (quien: string, seq: number) => ({ erpUsuario: `sub-${quien}`, nombre: quien, en: hora(seq) });

describe("TR4-25: cortesDePieza, los conjuntos del §9", () => {
  const de = (pieza: PiezaPlaca, cortes = PLACA_1.cortes) => cortesDePieza(pieza, cortes, TOL).sort();

  it("placa 1: A, B, C y D", () => {
    expect(PLACA_1.piezas.map((p) => de(p))).toEqual(
      [
        [P1.V1, P1.H1],
        [P1.H1, P1.H2, P1.V2],
        [P1.H1, P1.H2, P1.V2, P1.V3],
        [P1.V1, P1.H3, P1.V4],
      ].map((c) => c.sort()),
    );
  });

  it("placa 2: las dos golas", () => {
    expect(PLACA_2.piezas.map((p) => de(p, PLACA_2.cortes))).toEqual(
      [
        [P2.H1, P2.V1],
        [P2.H1, P2.H2, P2.V1],
      ].map((c) => c.sort()),
    );
  });

  const pieza: PiezaPlaca = { indice: 0, letra: "A", x: 100, y: 100, ancho: 200, alto: 100 };

  it("tolerancia inclusive en la distancia al lado", () => {
    const cortes = [corte("a-3,5", [96.5, 0, 96.5, 300], 1), corte("a-3,6", [303.6, 0, 303.6, 300], 1)];
    expect(cortesDePieza(pieza, cortes, TOL)).toEqual(["a-3,5"]);
  });

  it("tiene que cubrir al menos la mitad del lado", () => {
    const cortes = [
      corte("mitad-del-alto", [100, 150, 100, 400], 2),
      corte("menos-de-la-mitad-del-alto", [300, 151, 300, 400], 2),
      corte("mitad-del-ancho", [0, 100, 200, 100], 2),
      corte("menos-de-la-mitad-del-ancho", [0, 200, 199, 200], 2),
    ];
    expect(cortesDePieza(pieza, cortes, TOL)).toEqual(["mitad-del-alto", "mitad-del-ancho"]);
  });

  it("una oblicua nunca delimita", () => {
    expect(cortesDePieza(pieza, [corte("o", [100, 100, 104, 200], null)], TOL)).toEqual([]);
  });
});

describe("TR4-25: cortesDeBorde (D-R4-5)", () => {
  const MEDIDAS = { anchoMm: 1000, altoMm: 800 };
  const caja = (x: number, y: number, ancho: number, alto: number): PiezaPlaca => ({ indice: 0, letra: "A", x, y, ancho, alto });
  const deBorde = (piezas: PiezaPlaca[], cortes: CortePlaca[]) => cortesDeBorde(piezas, cortes, MEDIDAS, PARAMETROS_POR_DEFECTO);

  it("gabinete: v:7.0 y h:7.0 son de borde; v:809.5 y h:1617.6 separan el sobrante y no", () => {
    const borde = cortesDeBorde(PIEZAS_GABINETE, GABINETE, MEDIDAS_GABINETE, PARAMETROS_POR_DEFECTO);
    expect(borde).toEqual(["v:7.0:0.0-2070.0", "h:7.0:10.0-2800.0"]);
  });

  // Revisión a mano de las placas sintéticas: los únicos cortes sin piezas de un lado quedan lejos de ese borde.
  // Placa 1 (2000 × 1200): H2 a 344 mm del inferior y V4 a 514 mm del derecho.
  // Placa 2 (1000 × 500): H2 a 422 mm del inferior y V1 a 594 mm del derecho.
  it.each([
    ["placa 1", PLACA_1],
    ["placa 2", PLACA_2],
  ])("%s sintética: ningún corte de borde", (_, placa) => {
    expect(cortesDeBorde(placa.piezas, placa.cortes, placa, PARAMETROS_POR_DEFECTO)).toEqual([]);
  });

  it("el refilado de los cuatro bordes", () => {
    const cortes = [
      corte("izquierdo", [7, 0, 7, 800], 1),
      corte("derecho", [993, 0, 993, 800], 1),
      corte("superior", [0, 7, 1000, 7], 1),
      corte("inferior", [0, 793, 1000, 793], 1),
    ];
    expect(deBorde([caja(10, 10, 980, 780)], cortes)).toEqual(["izquierdo", "derecho", "superior", "inferior"]);
  });

  it("hasta holguraNivel1Mm (30) inclusive", () => {
    const cortes = [
      corte("a-30", [30, 0, 30, 800], 1),
      corte("a-30,1", [30.1, 0, 30.1, 800], 1),
      corte("a-30-del-derecho", [970, 0, 970, 800], 1),
      corte("a-30,1-del-derecho", [969.9, 0, 969.9, 800], 1),
    ];
    expect(deBorde([caja(33, 10, 934, 780)], cortes)).toEqual(["a-30", "a-30-del-derecho"]);
  });

  it("con una pieza entre el corte y el borde no lo es (con toleranciaContactoMm)", () => {
    const cortes = [corte("v", [20, 0, 20, 800], 1)];
    expect(deBorde([caja(16.5, 10, 500, 100)], cortes)).toEqual(["v"]);
    expect(deBorde([caja(16.4, 10, 500, 100)], cortes)).toEqual([]);
  });

  it("cuenta toda la placa de ese lado, no solo el tramo del corte (A-28)", () => {
    const corto = corte("h", [0, 20, 400, 20], 2);
    expect(deBorde([caja(0, 23, 400, 100), caja(600, 0, 300, 100)], [corto])).toEqual([]);
  });

  it("una oblicua nunca es de borde", () => {
    expect(deBorde([caja(100, 100, 200, 100)], [corte("o", [0, 0, 5, 800], null)])).toEqual([]);
  });
});

describe("TR4-26: plegarEventos", () => {
  it("sin eventos: seq 0 y nada hecho", () => {
    expect(plegarEventos([])).toEqual({ seq: 0, hechos: {} });
  });

  it("marcar y desmarcar; desmarcar uno sin hacer se ignora", () => {
    const estado = plegarEventos(eventos(["hecho", P1.V1], ["hecho", P1.H1], ["deshecho", P1.V1], ["deshecho", P1.H3]));
    expect(estado).toEqual({ seq: 4, hechos: { [P1.H1]: marca("Ana", 2) } });
  });

  it("un hecho repetido se ignora: queda la primera marca, con su hora", () => {
    const estado = plegarEventos(eventos(["hecho", P1.V1, "Ana"], ["hecho", P1.V1, "Bruno"]));
    expect(estado).toEqual({ seq: 2, hechos: { [P1.V1]: marca("Ana", 1) } });
  });

  it("hecho, deshecho y hecho: queda la segunda marca", () => {
    const estado = plegarEventos(eventos(["hecho", P1.V1, "Ana"], ["deshecho", P1.V1, "Ana"], ["hecho", P1.V1, "Bruno"]));
    expect(estado.hechos).toEqual({ [P1.V1]: marca("Bruno", 3) });
  });

  it("reinicio vacía, y el próximo hecho es una marca nueva", () => {
    const base: Paso[] = [["hecho", P1.V1], ["hecho", P1.H1], ["reinicio", null]];
    expect(plegarEventos(eventos(...base))).toEqual({ seq: 3, hechos: {} });
    expect(plegarEventos(eventos(...base, ["hecho", P1.V1, "Bruno"])).hechos).toEqual({ [P1.V1]: marca("Bruno", 4) });
  });

  it("el orden es el de seq, no el de la lista; la entrada no cambia", () => {
    const lista = eventos(["hecho", P1.V1], ["deshecho", P1.V1]).reverse();
    const antes = structuredClone(lista);
    expect(plegarEventos(lista)).toEqual({ seq: 2, hechos: {} });
    expect(lista).toEqual(antes);
  });

  const [uno, dos, tres] = eventos(["hecho", P1.V1], ["hecho", P1.H1], ["hecho", P1.H2]);

  it.each([
    ["seq con hueco", [uno, tres]],
    ["no empieza en 1", [dos, tres]],
    ["seq repetida", [uno, { ...dos, seq: 1 }]],
    ["otra posición de la placa", [uno, { ...dos, placa: { ...REF, posicion: 2 } }]],
    ["otro sha256", [uno, { ...dos, placa: { ...REF, sha256: "b".repeat(64) } }]],
  ])("SecuenciaDeEventosInvalidaError: %s", (_, lista) => {
    expect(() => plegarEventos(lista)).toThrow(SecuenciaDeEventosInvalidaError);
    expect(() => objetivoDeshacer(lista)).toThrow(SecuenciaDeEventosInvalidaError);
  });
});

describe("TR4-26: siguienteCorte", () => {
  const orden = ordenarCortes(PLACA_1.cortes);

  it("el primero del orden que no está hecho, aunque se haya marcado salteado", () => {
    expect(siguienteCorte(orden, plegarEventos([]))).toBe(P1.V1);
    expect(siguienteCorte(orden, plegarEventos(eventos(["hecho", P1.H1])))).toBe(P1.V1);
    expect(siguienteCorte(orden, plegarEventos(eventos(["hecho", P1.V1], ["hecho", P1.H1])))).toBe(P1.H3);
  });

  it("null con todos hechos o sin cortes", () => {
    const todos = plegarEventos(eventos(...orden.map((id): Paso => ["hecho", id])));
    expect(siguienteCorte(orden, todos)).toBeNull();
    expect(siguienteCorte([], plegarEventos([]))).toBeNull();
  });
});

describe("TR4-26: piezasCortadas", () => {
  const cortadas = (...pasos: Paso[]) =>
    piezasCortadas(PLACA_1.piezas, PLACA_1.cortes, plegarEventos(eventos(...pasos)), PLACA_1, PARAMETROS_POR_DEFECTO);

  it("V1 y H1 en la placa 1: queda cortada A", () => {
    expect(cortadas(["hecho", P1.V1])).toEqual([]);
    expect(cortadas(["hecho", P1.V1], ["hecho", P1.H1])).toEqual([0]);
  });

  it("al desmarcar uno de sus cortes deja de estarlo", () => {
    expect(cortadas(["hecho", P1.V1], ["hecho", P1.H1], ["deshecho", P1.H1])).toEqual([]);
  });

  it("devuelve el indice de cada pieza, no su posición en la lista", () => {
    const estado = plegarEventos(eventos(["hecho", P1.V1], ["hecho", P1.H1]));
    expect(piezasCortadas([...PLACA_1.piezas].reverse(), PLACA_1.cortes, estado, PLACA_1, PARAMETROS_POR_DEFECTO)).toEqual([0]);
  });

  it("una pieza sin cortes que la delimiten nunca queda cortada", () => {
    const suelta: PiezaPlaca = { indice: 0, letra: "Z", x: 1600, y: 800, ancho: 100, alto: 100 };
    const todos = plegarEventos(eventos(...PLACA_1.cortes.map((c): Paso => ["hecho", c.corteId])));
    expect(piezasCortadas([suelta], PLACA_1.cortes, todos, PLACA_1, PARAMETROS_POR_DEFECTO)).toEqual([]);
  });
});

describe("TR4-26: piezasCortadas sin los cortes de borde (D-R4-5)", () => {
  const REFILADO = ["v:7.0:0.0-2070.0", "h:7.0:10.0-2800.0"];
  const SIN_REFILADO = GABINETE.map((c) => c.corteId).filter((id) => !REFILADO.includes(id));
  const cortadas = (ids: readonly string[], piezas = PIEZAS_GABINETE, cortes = GABINETE) => {
    const estado = plegarEventos(eventos(...ids.map((id): Paso => ["hecho", id])));
    return piezasCortadas(piezas, cortes, estado, MEDIDAS_GABINETE, PARAMETROS_POR_DEFECTO);
  };

  it("A queda cortada con v:809.5 y h:409.5, sin marcar el refilado", () => {
    expect(cortadas(["v:809.5:10.0-2070.0", "h:409.5:10.0-809.5"])).toEqual([0]);
  });

  it("con todos menos el refilado, las 4 piezas", () => {
    expect(cortadas(SIN_REFILADO)).toEqual([0, 1, 2, 3]);
  });

  it("el que separa el sobrante sí hace falta: sin h:1617.6 la C de abajo no está cortada", () => {
    expect(cortadas(SIN_REFILADO.filter((id) => id !== "h:1617.6:10.0-809.5"))).toEqual([0, 1, 2]);
  });

  it("el refilado solo no corta ninguna pieza", () => {
    expect(cortadas(REFILADO)).toEqual([]);
  });

  it("una pieza delimitada solo por cortes de borde no queda cortada (A-28)", () => {
    const refilado = GABINETE.filter((c) => REFILADO.includes(c.corteId));
    expect(cortadas(REFILADO, [PIEZAS_GABINETE[0]], refilado)).toEqual([]);
  });
});

describe("TR4-26: objetivoDeshacer (A-17)", () => {
  it("el último marcado que sigue hecho, lo haya marcado quien sea", () => {
    expect(objetivoDeshacer(eventos(["hecho", P1.V1, "Ana"], ["hecho", P1.H1, "Bruno"]))).toBe(P1.H1);
    expect(objetivoDeshacer(eventos(["hecho", P1.V1], ["hecho", P1.H1], ["deshecho", P1.H1]))).toBe(P1.V1);
  });

  it("un hecho repetido no cuenta: V1, H1 y V1 repetido deshace H1", () => {
    expect(objetivoDeshacer(eventos(["hecho", P1.V1], ["hecho", P1.H1], ["hecho", P1.V1]))).toBe(P1.H1);
  });

  it("null sin eventos, con todo deshecho o después de un reinicio (no lo deshace)", () => {
    expect(objetivoDeshacer([])).toBeNull();
    expect(objetivoDeshacer(eventos(["hecho", P1.V1], ["deshecho", P1.V1]))).toBeNull();
    expect(objetivoDeshacer(eventos(["hecho", P1.V1], ["reinicio", null]))).toBeNull();
  });
});
