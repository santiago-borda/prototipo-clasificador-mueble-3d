// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): lógica de vista pura de la sección de cortes (src/lib/cortes/vista.ts).
// TR4-47, TR4-55 (puras), TR4-56 (objetivoDelToque) y lo que la pantalla muestra de cada corte y de cada pieza.
// Datos: fixture sintético del §9 (NO ES DATO REAL) y gabinete del equipo (tests/cortes/datos.ts).

import { describe, expect, it } from "vitest";
import type { PiezaPlaca } from "@/lib/cortes/tipos";
import {
  ariaPieza,
  etiquetaPestana,
  formatoMm,
  horaCorta,
  mensajeDeCarga,
  nombreVisible,
  queHacerConError,
  objetivoDelToque,
  RADIO_TOQUE_PX,
  resumenDePieza,
  rotulosPieza,
  TEXTO_ORDEN_PROPUESTO,
  textoCorte,
  textoCortesDePieza,
  textoRefilado,
  textoRegistro,
  vistaDePlaca,
  type PiezaApi,
  type PlacaApiOk,
} from "@/lib/cortes/vista";
import { corte, GABINETE, MEDIDAS_GABINETE, P1, PIEZAS_GABINETE, PLACA_1, PLACA_2 } from "./datos";

/** Una pieza como la sirve la API (§5.6), a partir de una pieza del parser. */
const pieza = (p: PiezaPlaca, extra: Partial<PiezaApi> = {}): PiezaApi => ({
  ...p,
  codigo: null,
  nombre: null,
  qrId: null,
  finalesMm: null,
  rotada: false,
  cortes: [],
  ...extra,
});

const C01 = pieza(PLACA_1.piezas[0], { codigo: "0001-01-M01-C01", nombre: "SINTÉTICO C01", finalesMm: [980, 550, 18], qrId: "erp-x-c01" });
const C91 = pieza(PLACA_1.piezas[2], { codigo: "9999-01-M01-C91", nombre: "SINTÉTICO C91", finalesMm: [300, 300, 18] });
const C07 = pieza(PLACA_2.piezas[0], { codigo: "0001-01-M01-C07", nombre: "SINTÉTICO C07", finalesMm: [404, 36, 18] });

// Cortes de cada pieza del gabinete (los que devuelve cortesDePieza con 3,5 mm).
const PIEZA_CORTES: string[][] = [
  ["v:7.0:0.0-2070.0", "h:7.0:10.0-2800.0", "v:809.5:10.0-2070.0", "h:409.5:10.0-809.5"],
  ["v:7.0:0.0-2070.0", "h:409.5:10.0-809.5", "h:812.2:10.0-809.5", "v:773.7:412.5-812.2"],
  ["v:7.0:0.0-2070.0", "h:812.2:10.0-809.5", "h:1214.9:10.0-809.5", "v:709.7:815.2-1214.9"],
  ["v:7.0:0.0-2070.0", "h:1214.9:10.0-809.5", "h:1617.6:10.0-809.5", "v:709.7:1217.9-1617.6"],
];

const textos = (lineas: { texto: string }[]) => lineas.map((l) => l.texto);

describe("formatoMm: medidas con coma decimal, sin separador de miles", () => {
  it("enteros tal cual, un decimal con coma, redondeo a 0,1", () => {
    expect([formatoMm(980), formatoMm(2070), formatoMm(799.56), formatoMm(809.5), formatoMm(0.04)]).toEqual(["980", "2070", "799,6", "809,5", "0"]);
  });
});

describe("TR4-47 y TR4-55: rótulos de las piezas en la placa", () => {
  it("C01 (980 × 550): código y «980 × 550» en los dos anchos; completo en ≥ sm, Cxx en < sm", () => {
    expect(textos(rotulosPieza(C01, 2000, "ancho"))).toEqual(["0001-01-M01-C01", "980 × 550"]);
    expect(textos(rotulosPieza(C01, 2000, "angosto"))).toEqual(["C01", "980 × 550"]);
  });

  it("C91 (300 × 300): medidas en ≥ sm y no en < sm (va solo el código)", () => {
    expect(textos(rotulosPieza(C91, 2000, "ancho"))).toEqual(["9999-01-M01-C91", "300 × 300"]);
    expect(textos(rotulosPieza(C91, 2000, "angosto"))).toEqual(["C91"]);
  });

  it("C07 (gola 404 × 36): nunca las medidas; el código solo en ≥ sm; en < sm, sin rótulo", () => {
    expect(textos(rotulosPieza(C07, 1000, "ancho"))).toEqual(["0001-01-M01-C07"]);
    expect(rotulosPieza(C07, 1000, "angosto")).toEqual([]);
  });

  it("tamaños según §6.5: dos líneas, una sola línea y el mínimo de cada ancho", () => {
    // C01 ≥ sm: código = min(0,35 × 550, 980 / (0,6 × 15)); medidas = min(0,25 × 550, 980 / (0,6 × 9)).
    const [codigo, medidas] = rotulosPieza(C01, 2000, "ancho");
    expect(codigo.fuenteMm).toBeCloseTo(980 / 9, 6);
    expect(medidas.fuenteMm).toBeCloseTo(0.25 * 550, 6);
    // C91 < sm: solo el código, min(0,5 × 300, 300 / (0,6 × 3)).
    expect(rotulosPieza(C91, 2000, "angosto")[0].fuenteMm).toBeCloseTo(150, 6);
    // C07 ≥ sm: solo el código, min(0,5 × 36, 404 / 9) = 18 ≥ 1,5 % de 1000.
    expect(rotulosPieza(C07, 1000, "ancho")[0].fuenteMm).toBeCloseTo(18, 6);
    // Con la placa más ancha el mínimo sube (1,5 % de 1300 = 19,5 > 18): sin rótulo.
    expect(rotulosPieza(C07, 1300, "ancho")).toEqual([]);
  });

  it("sin código: la letra y la caja del SVG con un decimal", () => {
    const sinCodigo = pieza(PIEZAS_GABINETE[0]);
    expect(textos(rotulosPieza(sinCodigo, MEDIDAS_GABINETE.anchoMm, "ancho"))).toEqual(["A", "799,6 × 399,6"]);
  });

  it("A-23: con la pieza rotada se escribe L × A del CSV, no como se ve en el dibujo", () => {
    const rotada = pieza({ indice: 0, letra: "A", x: 0, y: 0, ancho: 550, alto: 980 }, { codigo: "0001-01-M01-C01", finalesMm: [980, 550, 18], rotada: true });
    expect(textos(rotulosPieza(rotada, 2000, "ancho"))[1]).toBe("980 × 550");
  });
});

describe("textoCorte: sin «vertical» ni «horizontal» (D-R4-1)", () => {
  const [V1, H1] = [PLACA_1.cortes.find((c) => c.corteId === P1.V1)!, PLACA_1.cortes.find((c) => c.corteId === P1.H1)!];

  it("vertical de nivel 1: distancia al borde izquierdo, largo y «cruza toda la placa»", () => {
    expect(textoCorte(V1, 1, false)).toBe("Corte 1 · a 982 mm del borde izquierdo · largo 1200 mm · cruza toda la placa");
  });

  it("horizontal de nivel 2: distancia al borde superior y largo", () => {
    expect(textoCorte(H1, 3, false)).toBe("Corte 3 · a 552 mm del borde superior · largo 982 mm");
  });

  it("oblicua: «inclinado»; medidas con coma decimal", () => {
    expect(textoCorte(corte("o:0.0,0.0-60.0,80.0", [0, 0, 60, 80], null), 2, false)).toBe("Corte 2 · inclinado · largo 100 mm");
    const v809 = GABINETE.find((c) => c.corteId === "v:809.5:10.0-2070.0")!;
    expect(textoCorte(v809, 3, false)).toBe("Corte 3 · a 809,5 mm del borde izquierdo · largo 2060 mm · cruza toda la placa");
  });

  it("corte de borde (D-R4-5): solo «junto al borde», sin distancia, largo ni «cruza toda la placa»", () => {
    expect(textoCorte(GABINETE[0], 1, true)).toBe("Corte 1 · junto al borde");
  });

  it("el aviso del orden propuesto es el del §6.5", () => {
    expect(TEXTO_ORDEN_PROPUESTO).toBe(
      "Orden propuesto: primero los cortes que cruzan toda la placa. El resto es una lectura geométrica del diagrama, no confirmada con Casa Mueble.",
    );
  });

  it("ningún texto de la vista dice «vertical» ni «horizontal»", () => {
    const todos = [...PLACA_1.cortes, ...GABINETE].flatMap((c, i) => [textoCorte(c, i + 1, false), textoCorte(c, i + 1, true)]);
    expect(todos.filter((t) => /vertical|horizontal/i.test(t))).toEqual([]);
  });
});

describe("TR4-56: objetivoDelToque (A-25)", () => {
  const piezas1 = PLACA_1.piezas;
  const cortes1 = PLACA_1.cortes;

  it("RADIO_TOQUE_PX es 22 (44 px de ancho)", () => {
    expect(RADIO_TOQUE_PX).toBe(22);
  });

  it("sobre la línea: el corte", () => {
    expect(objetivoDelToque({ x: 982, y: 1000 }, piezas1, cortes1, 0.18)).toEqual({ tipo: "corte", corteId: P1.V1 });
  });

  it("fuera de una pieza: a 21 px, el corte; a 23 px, nada", () => {
    // 0,5 px por mm: 21 px = 42 mm debajo de H3 (y = 402), en el sobrante.
    expect(objetivoDelToque({ x: 1700, y: 444 }, piezas1, cortes1, 0.5)).toEqual({ tipo: "corte", corteId: P1.H3 });
    expect(objetivoDelToque({ x: 1700, y: 448 }, piezas1, cortes1, 0.5)).toBeNull();
  });

  it("dentro de una pieza chica el límite baja a ¼ de su lado menor", () => {
    // Gola de 36 mm a 0,5 px por mm: 18 px de alto, límite 4,5 px. H1 está en y = 38.
    const { piezas, cortes } = PLACA_2;
    expect(objetivoDelToque({ x: 200, y: 30 }, piezas, cortes, 0.5)).toEqual({ tipo: "corte", corteId: "h:38.0:0.0-406.0" }); // 4 px
    expect(objetivoDelToque({ x: 200, y: 26 }, piezas, cortes, 0.5)).toEqual({ tipo: "pieza", indice: 0 }); // 6 px: fuera sería el corte
  });

  it("en el centro de una pieza: la pieza", () => {
    expect(objetivoDelToque({ x: 490, y: 275 }, piezas1, cortes1, 0.18)).toEqual({ tipo: "pieza", indice: 0 });
  });

  it("en el vacío, lejos de todo: nada; sin cortes (SVG sin OCL_CUT) solo piezas", () => {
    expect(objetivoDelToque({ x: 1700, y: 1000 }, piezas1, cortes1, 0.18)).toBeNull();
    expect(objetivoDelToque({ x: 982, y: 1000 }, piezas1, [], 0.18)).toBeNull();
  });

  it("empate: gana el corteId menor en orden binario", () => {
    const a = corte("v:110.0:0.0-500.0", [110, 0, 110, 500], 1);
    const b = corte("v:100.0:0.0-500.0", [100, 0, 100, 500], 1);
    const c = corte("h:600.0:0.0-500.0", [0, 600, 500, 600], 1);
    expect(objetivoDelToque({ x: 105, y: 250 }, [], [a, b], 1)).toEqual({ tipo: "corte", corteId: b.corteId });
    expect(objetivoDelToque({ x: 105, y: 250 }, [], [b, a], 1)).toEqual({ tipo: "corte", corteId: b.corteId });
    expect(objetivoDelToque({ x: 500, y: 595 }, [], [c, corte("v:505.0:550.0-650.0", [505, 550, 505, 650], 1)], 1)).toEqual({ tipo: "corte", corteId: c.corteId });
  });
});

describe("vistaDePlaca y mini-ficha: contador, siguiente, piezas cortadas y refilado (D-R4-5)", () => {
  const gabinete: PlacaApiOk = {
    lectura: "ok",
    placaId: `${"a".repeat(64)}-1`,
    posicion: 1,
    nombre: "diagrama-blanco18",
    ...MEDIDAS_GABINETE,
    material: "Blanco 18",
    cortesHechos: 0,
    piezas: PIEZAS_GABINETE.map((p) => pieza(p, { cortes: GABINETE.filter((c) => PIEZA_CORTES[p.indice].includes(c.corteId)).map((c) => c.corteId) })),
    cortes: GABINETE,
    orden: GABINETE.map((c) => c.corteId),
    avisos: [],
  };

  it("v:809.5 y h:409.5 hechos: A cortada sin el refilado, «2 de 10» y el siguiente es el primero sin hacer", () => {
    const v = vistaDePlaca(gabinete, ["v:809.5:10.0-2070.0", "h:409.5:10.0-809.5"]);
    expect([...v.cortadas]).toEqual([0]);
    expect(v.contador).toEqual({ hechos: 2, total: 10 });
    expect(v.siguiente).toBe("v:7.0:0.0-2070.0");
    expect([...v.deBorde].sort()).toEqual(["h:7.0:10.0-2800.0", "v:7.0:0.0-2070.0"]);
    expect(v.numero.get("v:809.5:10.0-2070.0")).toBe(3);
  });

  it("un corteId que no es de la placa no cuenta", () => {
    expect(vistaDePlaca(gabinete, ["v:1.0:0.0-1.0"]).contador).toEqual({ hechos: 0, total: 10 });
  });

  it("mini-ficha: «Cortes de la pieza: N de M» sin los de borde; refilado solo si la pieza tiene", () => {
    const [A, B] = gabinete.piezas;
    const v = vistaDePlaca(gabinete, ["v:809.5:10.0-2070.0", "h:409.5:10.0-809.5", "v:7.0:0.0-2070.0"]);
    expect(textoCortesDePieza(resumenDePieza(A, v))).toBe("Cortes de la pieza: 2 de 2");
    expect(textoRefilado(resumenDePieza(A, v))).toBe("Refilado junto al borde: 1 de 2");
    expect(textoRefilado(resumenDePieza(B, v))).toBe("Refilado junto al borde: hecho");
    expect(textoRefilado(resumenDePieza(B, vistaDePlaca(gabinete, [])))).toBe("Refilado junto al borde: sin hacer");
    expect(textoCortesDePieza(resumenDePieza(B, v))).toBe("Cortes de la pieza: 1 de 3");
  });

  it("sin cortes de borde no hay línea de refilado; sin cortes, «sin cortes asociados»", () => {
    const placa1: PlacaApiOk = { ...gabinete, ...{ anchoMm: 2000, altoMm: 1200 }, piezas: [pieza(PLACA_1.piezas[0], { cortes: [P1.V1, P1.H1] })], cortes: PLACA_1.cortes, orden: PLACA_1.cortes.map((c) => c.corteId) };
    const v = vistaDePlaca(placa1, [P1.V1]);
    expect(textoRefilado(resumenDePieza(placa1.piezas[0], v))).toBeNull();
    expect(textoCortesDePieza(resumenDePieza(placa1.piezas[0], v))).toBe("Cortes de la pieza: 1 de 2");
    expect(textoCortesDePieza(resumenDePieza(pieza(PLACA_1.piezas[1]), v))).toBe("Cortes de la pieza: sin cortes asociados");
  });
});


describe("textos de la pantalla", () => {
  it("nombre visible: el del CSV; sin nombre, como el visor («Pieza C04»); sin código, la letra", () => {
    expect(nombreVisible(C01)).toBe("SINTÉTICO C01");
    expect(nombreVisible({ ...C01, nombre: "" })).toBe("Pieza C01");
    expect(nombreVisible(pieza(PIEZAS_GABINETE[0]))).toBe("Pieza A (sin código)");
  });

  it("aria-label de una pieza: rótulo corto, medidas y si está cortada", () => {
    expect(ariaPieza(C01, true)).toBe("Pieza C01, 980 por 550, cortada");
    expect(ariaPieza(C91, false)).toBe("Pieza C91, 300 por 300");
    expect(ariaPieza(pieza(PIEZAS_GABINETE[0]), false)).toBe("Pieza A, 799,6 por 399,6");
  });

  it("pestañas: placa con material o «material sin identificar»; ilegible; diagrama de canto", () => {
    const base = { placaId: "x-1", posicion: 2, nombre: "placa-2" };
    expect(etiquetaPestana({ ...base, lectura: "ok", material: "Blanco Nature 18" } as PlacaApiOk)).toBe("Placa 2 · Blanco Nature 18");
    expect(etiquetaPestana({ ...base, lectura: "ok", material: null } as PlacaApiOk)).toBe("Placa 2 · material sin identificar");
    expect(etiquetaPestana({ ...base, lectura: "ilegible", mensaje: "x" })).toBe("Placa 2 · no se pudo leer");
    expect(etiquetaPestana({ ...base, lectura: "canto", anchoMm: 1, altoMm: 1, mensaje: "x" })).toBe("Canto · placa-2");
  });

  it("hora de Buenos Aires, HH:MM", () => {
    expect(horaCorta("2026-12-01T14:05:00Z")).toBe("11:05");
  });

  it("registro: quién, qué y a qué hora, con el número del corte en el orden propuesto", () => {
    const orden = [P1.V1, P1.H3, P1.H1];
    expect(textoRegistro({ seq: 3, tipo: "hecho", corteId: P1.H1, usuario: "Ana", en: "2026-12-01T14:05:00Z" }, orden)).toBe("11:05 · Ana marcó el corte 3");
    expect(textoRegistro({ seq: 4, tipo: "deshecho", corteId: P1.V1, usuario: "Bruno", en: "2026-12-01T14:06:00Z" }, orden)).toBe("11:06 · Bruno desmarcó el corte 1");
    expect(textoRegistro({ seq: 5, tipo: "reinicio", corteId: null, usuario: "Ana", en: "2026-12-01T14:07:00Z" }, orden)).toBe("11:07 · Ana reinició la placa");
  });
});

describe("Errores de la API → qué hace la pantalla (§6.5; sin códigos técnicos a la vista)", () => {
  it.each([
    [{ status: null, error: null }, { tipo: "reintentar", texto: "sin conexión" }],
    [{ status: 503, error: "ocupado" }, { tipo: "reintentar", texto: "el sistema está ocupado" }],
    [{ status: 400, error: "pedido-invalido" }, { tipo: "reintentar", texto: "probá de nuevo" }],
    [{ status: 500, error: null }, { tipo: "reintentar", texto: "probá de nuevo" }],
    [{ status: 401, error: "no-autenticada" }, { tipo: "sesion-vencida" }],
    [{ status: 403, error: "origen" }, { tipo: "explicar", texto: "No se pudo guardar desde esta página. Volvé a abrir la pantalla desde el ERP." }],
    [{ status: 404, error: "envio-nuevo" }, { tipo: "envio-nuevo" }],
    [{ status: 404, error: "no-encontrado" }, { tipo: "explicar", texto: "Esta placa ya no está en el envío. Tocá «Actualizar»." }],
    [{ status: 404, error: "no-es-placa" }, { tipo: "explicar", texto: "Esta placa ya no está en el envío. Tocá «Actualizar»." }],
    [{ status: 409, error: "desactualizado" }, { tipo: "conflicto", texto: "Otra persona cambió los cortes: se actualizó la lista. Revisá y volvé a intentar." }],
    [{ status: 409, error: "nada-que-deshacer" }, { tipo: "conflicto", texto: "No había nada para deshacer: se actualizó la lista." }],
  ] as const)("queHacerConError(%j)", (e, esperado) => {
    expect(queHacerConError(e)).toEqual(esperado);
  });

  it.each([
    [{ status: null, error: null }, "Sin conexión. Revisá la red y tocá «Actualizar»."],
    [{ status: 404, error: "no-encontrado" }, "Este proyecto todavía no tiene un envío para cortar. Envialo desde el ERP."],
    [{ status: 404, error: "sin-listado" }, "El envío no trae un listado de piezas que se pueda leer. Volvé a enviar el proyecto desde el ERP."],
    [{ status: 500, error: null }, "Probá de nuevo en un rato."],
    [{ status: 401, error: "no-autenticada" }, null],
  ] as const)("mensajeDeCarga(%j): null = sesión vencida", (e, esperado) => {
    expect(mensajeDeCarga(e)).toBe(esperado);
  });
});
