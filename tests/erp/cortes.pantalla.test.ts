// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5 y §10, tabla F): la pantalla de cortes. Monta los componentes reales
// dentro de MarcoErp con un `fetch` simulado que llama a las funciones reales de la API (api.ts y cortes.ts) sobre
// la persistencia en memoria: las respuestas son las del §5.6, armadas con el fixture sintético del §9 (NO ES DATO
// REAL) o con el gabinete del equipo. Sin red. La sesión se crea con un validador de token falso (no hay ERP).

import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarcoErp } from "@/components/erp/MarcoErp";
import { ProyectoErp } from "@/components/erp/ProyectoErp";
import { SeccionCortes } from "@/components/erp/cortes/SeccionCortes";
import { TEXTO_ORDEN_PROPUESTO } from "@/lib/cortes/vista";
import { claveErp } from "@/lib/erp/defErp";
import { createMemoryPersistence } from "@/persistence/memory";
import { getListado, getProyecto, getSesion } from "@/server/integracion/api";
import { crearLecturaMemoizada, getCortes, getPlaca, postEvento, type DepsCortes } from "@/server/integracion/cortes";
import { crearSesion } from "@/server/integracion/sesion";
import { crearZip } from "../../erp-simulado/zip";
import { CASO_SINTETICO, configDePrueba, SVGS_SINTETICOS, UCP } from "../helpers/erp";

const RAIZ = path.resolve(__dirname, "..", "..");
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const fixture = (...ruta: string[]) => new Uint8Array(readFileSync(path.resolve(__dirname, "..", "fixtures", ...ruta)));

const [PLACA_1, PLACA_2] = SVGS_SINTETICOS.map((s) => s.datos);
const GABINETE = fixture("csv-ocl", "gabinete", "diagrama-blanco18.svg");
const CSV_GABINETE = fixture("csv-ocl", "gabinete", "gabinete-prueba-canto.csv");
const DOS_PLACAS: [string, Uint8Array][] = [
  ["sintetico-placa-1.svg", PLACA_1],
  ["sintetico-placa-2.svg", PLACA_2],
];

const P = "7f6d0000-0000-4000-8000-00000000f001";
const TENANT_ERP = "0c0a0000-0000-4000-8000-0000000000c1";
const V1 = "v:982.0:0.0-1200.0";
const H1 = "h:552.0:0.0-982.0";
const H3 = "h:402.0:982.0-2000.0";

interface Pedido {
  metodo: string;
  ruta: string;
  cuerpo: Record<string, unknown> | null;
}

interface Servidor {
  deps: DepsCortes;
  cookie: string;
  trabajoUuid: string;
  pedidos: Pedido[];
  /** Si devuelve "red", el fetch falla como sin conexión; una Response la responde en lugar de la API. */
  interceptar: ((p: Pedido) => Response | "red" | undefined) | null;
}

/** La API en memoria con un proyecto y su último envío `success`, con el diagrama de placas guardado. */
async function servidor(opciones: { svg?: [string, Uint8Array][]; csv?: Uint8Array; codigo?: string } = {}): Promise<Servidor> {
  const deps: DepsCortes = {
    persistence: createMemoryPersistence({ now: () => new Date() }),
    config: configDePrueba(),
    validarToken: async () => ({ erpUsuario: "5e5e0000-0000-4000-8000-00000000abcd", erpTenant: TENANT_ERP, exp: Math.floor(Date.now() / 1000) + 3600 }),
    fetchImpl: async () => {
      throw new Error("sin red");
    },
    ahora: () => new Date(),
    registrar: () => undefined,
    nuevoUuid: randomUUID,
    lecturaDePlacas: crearLecturaMemoizada(),
  };
  const { tokenDeSesion, session } = await crearSesion(deps, "token-falso");
  const { tenantId } = session;
  const projectId = await deps.persistence.projects.upsertErpProject(tenantId, {
    erpProjectId: P,
    code: opciones.codigo ?? "SINTETICO",
    name: "Caso sintético de cortes (no es dato real)",
    deliveryDate: null,
  });
  const csv = opciones.csv ?? CASO_SINTETICO.csv;
  await deps.persistence.almacen.guardar(tenantId, sha256(csv), csv, "csv");
  const { job } = await deps.persistence.jobs.create(tenantId, {
    envioUuid: randomUUID(),
    projectId,
    status: "success",
    message: "listo",
    model: { sha256: "a".repeat(64), version: 1, name: "sintetico-paneles.zip" },
    csv: { sha256: sha256(csv), version: 1, name: "sintetico-listado.csv" },
  });
  const zip = crearZip((opciones.svg ?? DOS_PLACAS).map(([nombre, datos]) => ({ nombre, datos })));
  await deps.persistence.almacen.guardar(tenantId, sha256(zip), zip, "svg");
  await deps.persistence.jobs.setSvg(tenantId, job.id, { estado: "guardado", sha256: sha256(zip), nombre: "diagrama-placas.zip", version: null, mensaje: null });
  return { deps, cookie: `ucp_sesion=${tokenDeSesion}`, trabajoUuid: job.id, pedidos: [], interceptar: null };
}

/** El fetch del navegador: lo que la pantalla pide va a la función de la API que sirve esa ruta. */
function fetchDe(s: Servidor): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    const ruta = new URL(url, UCP).pathname;
    const pedido: Pedido = { metodo, ruta, cuerpo: typeof init?.body === "string" ? JSON.parse(init.body) : null };
    s.pedidos.push(pedido);
    const interceptado = s.interceptar?.(pedido);
    if (interceptado === "red") throw new TypeError("Failed to fetch");
    if (interceptado) return interceptado;
    const headers = new Headers(init?.headers);
    headers.set("cookie", s.cookie);
    if (metodo === "POST") headers.set("origin", UCP);
    const req = new Request(new URL(url, UCP), { method: metodo, headers, body: init?.body });
    const id = "([^/]+)";
    const m = (patron: string) => new RegExp(`^/api/erp/proyectos/${id}${patron}$`).exec(ruta);
    let r: RegExpExecArray | null;
    if (ruta === "/api/erp/sesion") return getSesion(req, s.deps);
    if ((r = m(""))) return getProyecto(req, s.deps, r[1]);
    if ((r = m("/listado"))) return getListado(req, s.deps, r[1]);
    if ((r = m("/cortes"))) return getCortes(req, s.deps, r[1]);
    if ((r = m(`/cortes/${id}`))) return getPlaca(req, s.deps, r[1], r[2]);
    if ((r = m(`/cortes/${id}/eventos`)) && metodo === "POST") return postEvento(req, s.deps, r[1], r[2]);
    return new Response(JSON.stringify({ error: "no-encontrado" }), { status: 404 });
  }) as typeof fetch;
}

let root: Root;
let contenedor: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  contenedor = document.createElement("div");
  document.body.append(contenedor);
  root = createRoot(contenedor);
});

afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  vi.unstubAllGlobals();
});

// Sin `children` en las props: lint pide pasarlos como argumento de createElement (como en importador-csv.gate).
const Marco = MarcoErp as unknown as (props: { origenErp: string; proyectoUuid: string; loginDirecto: boolean }) => ReactNode;
const marco = (hijo: ReturnType<typeof createElement>) => createElement(Marco, { origenErp: "http://localhost:4010", proyectoUuid: P, loginDirecto: false }, hijo);

async function montar(s: Servidor): Promise<void> {
  vi.stubGlobal("fetch", fetchDe(s));
  await act(async () => root.render(marco(createElement(SeccionCortes, { proyectoUuid: P }))));
  await vi.waitFor(() => expect(contenedor.querySelector("[data-dibujo] svg")).not.toBeNull());
}

const $ = <T extends Element = Element>(selector: string) => contenedor.querySelector<T>(selector);
const $$ = (selector: string) => [...contenedor.querySelectorAll(selector)];
const texto = () => contenedor.textContent ?? "";
const check = (corteId: string) => $<HTMLInputElement>(`input[data-corte="${corteId}"]`)!;
const linea = (corteId: string) => $(`line[data-corte="${corteId}"]`)!;
const boton = (nombre: string) => $$("button").find((b) => b.textContent?.trim() === nombre) as HTMLButtonElement | undefined;
const eventos = (s: Servidor) => s.pedidos.filter((p) => p.metodo === "POST").map((p) => p.cuerpo);

async function tocar(el: Element) {
  await act(async () => (el as HTMLElement).click());
}

async function marcar(s: Servidor, corteId: string, valor = true) {
  await tocar(check(corteId));
  await vi.waitFor(() => expect(check(corteId).checked).toBe(valor));
}

/** Un toque en el dibujo, en mm de la placa: el <svg> mide 400 px de ancho en pantalla. */
async function tocarDibujo(punto: { x: number; y: number }, placa = { anchoMm: 2000, altoMm: 1200 }) {
  const svg = $<SVGSVGElement>("[data-dibujo] svg")!;
  const escala = 400 / placa.anchoMm;
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: 400, height: placa.altoMm * escala, right: 400, bottom: placa.altoMm * escala, toJSON: () => ({}) });
  await act(async () => svg.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, clientX: punto.x * escala, clientY: punto.y * escala })));
}

describe("TR4-44 (R4-44): «Orden propuesto» siempre a la vista; nunca «vertical» ni «horizontal» (D-R4-1)", () => {
  it("el aviso del §6.5 está en la pantalla y ni el texto ni los aria-label dicen la dirección", async () => {
    const s = await servidor();
    await montar(s);
    expect(texto()).toContain(TEXTO_ORDEN_PROPUESTO);
    const etiquetas = $$("[aria-label]").map((e) => e.getAttribute("aria-label"));
    expect([texto(), ...etiquetas].filter((t) => /vertical|horizontal/i.test(t ?? ""))).toEqual([]);
  });
});

describe("Encabezado, pestañas y dibujo", () => {
  it("proyecto, «Cortes», total del envío, «caso sintético» (D-R4-9) y una pestaña por placa con su material", async () => {
    const s = await servidor();
    await montar(s);
    expect(texto()).toContain("Proyecto SINTETICO");
    expect($("h1")?.textContent).toBe("Cortes");
    expect($("[data-total]")?.textContent).toBe("0 de 10 cortes en el envío");
    expect($("[data-sintetico]")?.textContent).toBe("Caso sintético — no es dato real");
    expect($$("[role=tab]").map((t) => t.textContent)).toEqual(["Placa 1 · Blanco Nature 18", "Placa 2 · SINTÉTICO 18"]);
    expect($("[role=tab][aria-selected=true]")?.textContent).toBe("Placa 1 · Blanco Nature 18");
  });

  it("otro código de proyecto: sin el rótulo de caso sintético", async () => {
    const s = await servidor({ codigo: "P-0142" });
    await montar(s);
    expect($("[data-sintetico]")).toBeNull();
  });

  it("la placa 1 dibujada: grupo con aria-label, 4 piezas tocables, 7 cortes y el primero del orden resaltado", async () => {
    const s = await servidor();
    await montar(s);
    expect($("[data-dibujo] svg")?.getAttribute("role")).toBe("group");
    expect($("[data-dibujo] svg")?.getAttribute("aria-label")).toBe("Placa de Blanco Nature 18: 4 piezas, 7 cortes");
    expect($$("[data-pieza]").map((g) => [g.getAttribute("role"), g.getAttribute("aria-label")])).toEqual([
      ["button", "Pieza C01, 980 por 550"],
      ["button", "Pieza C90, 600 por 300"],
      ["button", "Pieza C91, 300 por 300"],
      ["button", "Pieza C92, 500 por 400"],
    ]);
    expect($$("line[data-corte]")).toHaveLength(7);
    expect(linea(V1).getAttribute("class")).toContain("stroke-orange-500");
    expect(linea(H1).getAttribute("class")).toContain("stroke-slate-700");
    expect($("[data-placa]")?.textContent).toContain("0 de 7 cortes");
  });

  it("TR4-55 (render): medidas en la placa, completas en ≥ sm y Cxx en < sm", async () => {
    const s = await servidor();
    await montar(s);
    const a = $('[data-pieza="0"]')!;
    expect(a.querySelector("[data-rotulo=ancho]")?.textContent).toBe("0001-01-M01-C01980 × 550");
    expect(a.querySelector("[data-rotulo=angosto]")?.textContent).toBe("C01980 × 550");
    const c = $('[data-pieza="2"]')!;
    expect(c.querySelector("[data-rotulo=ancho]")?.textContent).toBe("9999-01-M01-C91300 × 300");
    expect(c.querySelector("[data-rotulo=angosto]")?.textContent).toBe("C91");
    expect(a.querySelector("[data-rotulo=ancho]")?.getAttribute("class")).toContain("hidden sm:inline");
    expect(a.querySelector("[data-rotulo=angosto]")?.getAttribute("class")).toContain("sm:hidden");
  });

  it("otra pestaña: la placa 2 y su estado", async () => {
    const s = await servidor();
    await montar(s);
    await tocar($$("[role=tab]")[1]);
    await vi.waitFor(() => expect($("[data-dibujo] svg")?.getAttribute("aria-label")).toBe("Placa de SINTÉTICO 18: 2 piezas, 3 cortes"));
    expect(s.pedidos.some((p) => p.metodo === "GET" && /\/cortes\/[0-9a-f]{64}-2$/.test(p.ruta))).toBe(true);
  });
});

describe("TR4-48 (R4-48): marcar desde la lista", () => {
  it("no se da por hecho hasta que responde la API; después atenúa el corte, resalta el siguiente y suma al contador", async () => {
    const s = await servidor();
    await montar(s);
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((r) => (liberar = r));
    const fetchReal = fetchDe(s);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") await espera;
      return fetchReal(url, init);
    });
    await tocar(check(V1));
    expect(check(V1).checked).toBe(false);
    expect($(`[data-item="${V1}"]`)?.textContent).toContain("Guardando…");
    await act(async () => liberar());
    await vi.waitFor(() => expect(check(V1).checked).toBe(true));
    expect(eventos(s)).toEqual([{ accion: "marcar", trabajoUuid: s.trabajoUuid, corteId: V1 }]);
    expect(linea(V1).getAttribute("class")).toContain("stroke-slate-300");
    expect(linea(V1).getAttribute("stroke-dasharray")).not.toBeNull();
    expect(linea(H3).getAttribute("class")).toContain("stroke-orange-500");
    expect($("[data-placa]")?.textContent).toContain("1 de 7 cortes");
    expect($("[data-total]")?.textContent).toBe("1 de 10 cortes en el envío");
  });

  it("con todos sus cortes hechos la pieza queda atenuada y con tilde", async () => {
    const s = await servidor();
    await montar(s);
    await marcar(s, V1);
    expect($('[data-pieza="0"]')?.getAttribute("aria-label")).toBe("Pieza C01, 980 por 550");
    await marcar(s, H1);
    expect($('[data-pieza="0"]')?.getAttribute("aria-label")).toBe("Pieza C01, 980 por 550, cortada");
    expect($('[data-pieza="0"]')?.getAttribute("class")).toContain("opacity-40");
    expect($('[data-tilde="0"]')?.textContent).toBe("✓");
    expect($('[data-tilde="1"]')).toBeNull();
  });

  it("desmarcar manda `desmarcar`; la lista dice el orden propuesto con «Corte n»", async () => {
    const s = await servidor();
    await montar(s);
    expect($$("[data-item]").map((li) => li.querySelector("label")?.textContent)).toEqual([
      "Corte 1 · a 982 mm del borde izquierdo · largo 1200 mm · cruza toda la placa",
      "Corte 2 · a 402 mm del borde superior · largo 1018 mm",
      "Corte 3 · a 552 mm del borde superior · largo 982 mm",
      "Corte 4 · a 856 mm del borde superior · largo 982 mm",
      "Corte 5 · a 602 mm del borde izquierdo · largo 304 mm",
      "Corte 6 · a 906 mm del borde izquierdo · largo 304 mm",
      "Corte 7 · a 1486 mm del borde izquierdo · largo 402 mm",
    ]);
    await marcar(s, V1);
    await marcar(s, V1, false);
    expect(eventos(s).map((e) => e?.accion)).toEqual(["marcar", "desmarcar"]);
  });

  it("gabinete (D-R4-5): v:809.5 y h:409.5 marcados → A con tilde sin el refilado y «2 de 10»; el refilado se lee «junto al borde»", async () => {
    const s = await servidor({ svg: [["diagrama-blanco18.svg", GABINETE]], csv: CSV_GABINETE });
    await montar(s);
    await marcar(s, "v:809.5:10.0-2070.0");
    await marcar(s, "h:409.5:10.0-809.5");
    expect($('[data-pieza="0"]')?.getAttribute("aria-label")).toBe("Pieza C03, 800 por 400, cortada");
    expect($("[data-placa]")?.textContent).toContain("2 de 10 cortes");
    expect($('[data-item="v:7.0:0.0-2070.0"] label')?.textContent).toBe("Corte 1 · junto al borde");
    expect($('[data-item="h:7.0:10.0-2800.0"] label')?.textContent).toBe("Corte 2 · junto al borde");
  });
});

describe("TR4-56 (R4-56, render): tocar el dibujo", () => {
  it("un toque en V1 manda `marcar`, otro `desmarcar`; en el centro de A abre la mini-ficha sin mandar nada", async () => {
    const s = await servidor();
    await montar(s);
    await tocarDibujo({ x: 982, y: 1000 });
    await vi.waitFor(() => expect(check(V1).checked).toBe(true));
    await tocarDibujo({ x: 982, y: 1000 });
    await vi.waitFor(() => expect(check(V1).checked).toBe(false));
    expect(eventos(s).map((e) => [e?.accion, e?.corteId])).toEqual([
      ["marcar", V1],
      ["desmarcar", V1],
    ]);
    await tocarDibujo({ x: 490, y: 275 });
    expect($("[data-mini-ficha]")).not.toBeNull();
    expect(eventos(s)).toHaveLength(2);
  });

  it("con un pedido en curso para ese corte, otro toque se ignora", async () => {
    const s = await servidor();
    await montar(s);
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((r) => (liberar = r));
    const fetchReal = fetchDe(s);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") await espera;
      return fetchReal(url, init);
    });
    await tocarDibujo({ x: 982, y: 1000 });
    await tocarDibujo({ x: 982, y: 1000 });
    await act(async () => liberar());
    await vi.waitFor(() => expect(check(V1).checked).toBe(true));
    expect(eventos(s)).toHaveLength(1);
  });
});

describe("TR4-49 (R4-49): mini-ficha", () => {
  it("código, nombre, medidas finales y en la placa, material, piezas del código, cortes y «Ver ficha» al visor del ERP", async () => {
    const s = await servidor();
    await montar(s);
    await tocarDibujo({ x: 490, y: 275 });
    const ficha = $("[data-mini-ficha]")!;
    for (const t of ["0001-01-M01-C01", "SINTÉTICO C01", "980 × 550 × 18 mm", "En la placa: 980 × 550 mm", "Blanco Nature 18", "Piezas de este código en esta placa: 1", "Cortes de la pieza: 0 de 2"]) {
      expect(ficha.textContent).toContain(t);
    }
    expect(ficha.textContent).not.toContain("Refilado");
    const enlace = [...ficha.querySelectorAll("a")].find((a) => a.textContent === "Ver ficha");
    expect(enlace?.getAttribute("href")).toBe(`/erp/proyectos/${P}/visor/erp-${claveErp(s.trabajoUuid)}-c01`);
  });

  it("gabinete: la pieza A cuenta 2 cortes sin el refilado y suma la línea del refilado", async () => {
    const s = await servidor({ svg: [["diagrama-blanco18.svg", GABINETE]], csv: CSV_GABINETE });
    await montar(s);
    await marcar(s, "v:809.5:10.0-2070.0");
    await tocarDibujo({ x: 400, y: 200 }, { anchoMm: 2800, altoMm: 2070 });
    const ficha = $("[data-mini-ficha]")!;
    expect(ficha.textContent).toContain("Cortes de la pieza: 1 de 2");
    expect(ficha.textContent).toContain("Refilado junto al borde: sin hacer");
    expect(ficha.textContent).toContain("En la placa: 799,6 × 399,6 mm");
  });

  it("sin código: «Esta pieza no tiene código: no hay ficha», sin enlace", async () => {
    // El gabinete con el listado sintético: el material no se puede inferir y las piezas quedan sin código.
    const s = await servidor({ svg: [["diagrama-blanco18.svg", GABINETE]] });
    await montar(s);
    await tocarDibujo({ x: 400, y: 200 }, { anchoMm: 2800, altoMm: 2070 });
    const ficha = $("[data-mini-ficha]")!;
    expect(ficha.textContent).toContain("Esta pieza no tiene código: no hay ficha");
    expect(ficha.querySelector("a")).toBeNull();
  });

  it("«Cerrar» la saca", async () => {
    const s = await servidor();
    await montar(s);
    await tocarDibujo({ x: 490, y: 275 });
    await tocar(boton("Cerrar")!);
    expect($("[data-mini-ficha]")).toBeNull();
  });
});

describe("¿Quién corta? (A-14)", () => {
  it("se guarda en el navegador, viaja con cada evento y la lista dice quién marcó y a qué hora", async () => {
    localStorage.setItem("ucp:cortes:nombre", "Ana");
    const s = await servidor();
    await montar(s);
    expect($<HTMLInputElement>("#quien-corta")?.value).toBe("Ana");
    await marcar(s, V1);
    expect(eventos(s)[0]).toMatchObject({ nombre: "Ana" });
    expect($(`[data-item="${V1}"]`)?.textContent).toMatch(/Ana · \d\d:\d\d/);

    const entrada = $<HTMLInputElement>("#quien-corta")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(entrada, "Bruno");
      entrada.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(localStorage.getItem("ucp:cortes:nombre")).toBe("Bruno");
    expect(entrada.maxLength).toBe(60);
  });

  it("sin nombre: no se manda y se ve «Usuario del ERP ···» con los últimos 4 del usuario", async () => {
    const s = await servidor();
    await montar(s);
    await marcar(s, V1);
    expect(eventos(s)[0]).not.toHaveProperty("nombre");
    expect($(`[data-item="${V1}"]`)?.textContent).toContain("Usuario del ERP ···abcd");
  });
});

describe("Deshacer y Reiniciar (D-R4-3) y TR4-52 (R4-52)", () => {
  it("«Deshacer» manda `deshacer` con la `seq` que se ve y revierte el último", async () => {
    const s = await servidor();
    await montar(s);
    await marcar(s, V1);
    await marcar(s, H1);
    await tocar(boton("Deshacer")!);
    await vi.waitFor(() => expect(check(H1).checked).toBe(false));
    expect(check(V1).checked).toBe(true);
    expect(eventos(s).at(-1)).toEqual({ accion: "deshacer", trabajoUuid: s.trabajoUuid, base: 2 });
  });

  it("«Reiniciar» pide confirmación: «Cancelar» no manda nada; «Sí, reiniciar» manda `reiniciar` con `base`", async () => {
    const s = await servidor();
    await montar(s);
    await marcar(s, V1);
    await tocar(boton("Reiniciar")!);
    expect(texto()).toContain("¿Reiniciar la placa? Todos los cortes quedan sin hacer.");
    await tocar(boton("Cancelar")!);
    expect(eventos(s)).toHaveLength(1);
    expect(texto()).not.toContain("¿Reiniciar la placa?");
    await tocar(boton("Reiniciar")!);
    await tocar(boton("Sí, reiniciar")!);
    await vi.waitFor(() => expect(check(V1).checked).toBe(false));
    expect(eventos(s).at(-1)).toEqual({ accion: "reiniciar", trabajoUuid: s.trabajoUuid, base: 1 });
  });

  it("el registro lista los eventos, el más nuevo primero", async () => {
    localStorage.setItem("ucp:cortes:nombre", "Ana");
    const s = await servidor();
    await montar(s);
    await marcar(s, V1);
    await marcar(s, H1);
    const lineas = $$("[data-registro] li").map((li) => li.textContent);
    expect(lineas).toHaveLength(2);
    expect(lineas[0]).toMatch(/^\d\d:\d\d · Ana marcó el corte 3$/);
    expect(lineas[1]).toMatch(/^\d\d:\d\d · Ana marcó el corte 1$/);
  });
});

describe("Sin conexión (pautas de taller): el check no se da por hecho y se puede reintentar", () => {
  it("si el pedido falla, queda sin marcar con «No se guardó» y «Reintentar»; al reintentar con red, se marca", async () => {
    const s = await servidor();
    await montar(s);
    s.interceptar = (p) => (p.metodo === "POST" ? "red" : undefined);
    await tocar(check(V1));
    await vi.waitFor(() => expect($(`[data-item="${V1}"] [role=alert]`)?.textContent).toContain("No se guardó"));
    expect(check(V1).checked).toBe(false);
    s.interceptar = null;
    await tocar([...$(`[data-item="${V1}"]`)!.querySelectorAll("button")].find((b) => b.textContent === "Reintentar")!);
    await vi.waitFor(() => expect(check(V1).checked).toBe(true));
    expect($(`[data-item="${V1}"] [role=alert]`)).toBeNull();
  });
});

describe("TR4-57 (R4-57): en < sm la placa ocupa el ancho y la lista va debajo", () => {
  it("el dibujo va antes que la lista en el documento, sin margen lateral en < sm, y en lg en dos columnas", async () => {
    const s = await servidor();
    await montar(s);
    const dibujo = $("[data-dibujo]")!;
    const lista = $("[data-lista]")!;
    expect(dibujo.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dibujo.className.split(" ")).toEqual(expect.arrayContaining(["-mx-4", "sm:mx-0"]));
    expect(dibujo.parentElement?.className.split(" ")).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "lg:grid-cols-[2fr_1fr]"]));
    expect($<HTMLInputElement>(`input[data-corte="${V1}"]`)?.closest("label")?.className).toContain("min-h-11");
  });
});

describe("ProyectoErp: la sección «Cortes» con «Ver cortes»", () => {
  it("con modelo, enlaza a /erp/proyectos/{uuid}/cortes", async () => {
    const s = await servidor();
    vi.stubGlobal("fetch", fetchDe(s));
    await act(async () => root.render(marco(createElement(ProyectoErp, { proyectoUuid: P }))));
    await vi.waitFor(() => expect($$("a").find((a) => a.textContent === "Ver cortes")).toBeDefined());
    expect($$("a").find((a) => a.textContent === "Ver cortes")?.getAttribute("href")).toBe(`/erp/proyectos/${P}/cortes`);
  });
});

// --- Estáticas ---

const CARPETA = path.join(RAIZ, "src", "components", "erp", "cortes");
const ARCHIVOS = () => [...readdirSync(CARPETA).map((f) => path.join(CARPETA, f)), path.join(RAIZ, "src", "lib", "cortes", "vista.ts")];

describe("TR4-45 (R4-45): sin azul en la pantalla de cortes", () => {
  it("están los componentes del §6.5", () => {
    expect(readdirSync(CARPETA)).toEqual(expect.arrayContaining(["SeccionCortes.tsx", "PlacaDibujo.tsx", "ListaCortes.tsx", "MiniFicha.tsx", "RegistroCortes.tsx"]));
  });

  it("ninguna clase blue-* ni sky-*", () => {
    expect(ARCHIVOS().filter((f) => /\b(blue|sky)-\d/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

describe("TR4-46 (R4-46): el SVG crudo nunca se incrusta", () => {
  it("sin dangerouslySetInnerHTML, innerHTML, <img>, <object>, <embed> ni <iframe> en el código", () => {
    expect(ARCHIVOS().filter((f) => /dangerouslySetInnerHTML|innerHTML|<img\b|<object\b|<embed\b|<iframe\b|<foreignObject\b/.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("y en lo dibujado: ni imágenes ni objetos", async () => {
    const s = await servidor();
    await montar(s);
    expect($$("img, object, embed, iframe, foreignObject, image, use, script")).toEqual([]);
  });
});
