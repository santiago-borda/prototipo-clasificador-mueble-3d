// @vitest-environment node
// R4-E (docs/spec-r4-seccion-de-cortes.md §5.6): la API de cortes. TR4-36 a TR4-38 y TR4-40 a TR4-43.
// Los datos se cargan directo con los repositorios (no por la recepción). Todas las placas son DATOS SINTÉTICOS o el
// gabinete del fixture del spike. Sin red; TR4-36 corre además contra PostgreSQL con TEST_DATABASE_URL.

import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { leerPlaca } from "@/lib/cortes/placa";
import { defDesdeListadoErp } from "@/lib/erp/defErp";
import { leerCsvDelEnvio } from "@/lib/csv-ocl/envio";
import { SecuenciaDeCortesDesactualizadaError, type Persistence } from "@/persistence/ports";
import { createSqlPersistence } from "@/persistence/sql";
import { postSesion } from "@/server/integracion/api";
import { crearLecturaMemoizada, getCortes, getPlaca, postEvento, type DepsCortes } from "@/server/integracion/cortes";
import { cookieDeSesion } from "@/server/integracion/http";
import { leerSesion } from "@/server/integracion/sesion";
import { crearZip } from "../../erp-simulado/zip";
import { ANA, BRUNO, CARLA, CASO_SINTETICO, cookieDe, crearEntorno, get, post, SVGS_SINTETICOS, type Entorno } from "../helpers/erp";
import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../persistence/postgres";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const fixture = (...ruta: string[]) => new Uint8Array(readFileSync(path.resolve(__dirname, "..", "fixtures", ...ruta)));
const texto = (s: string) => new TextEncoder().encode(s);

const [PLACA_1, PLACA_2] = SVGS_SINTETICOS.map((s) => s.datos);
const GABINETE = fixture("csv-ocl", "gabinete", "diagrama-blanco18.svg");
const CANTO = fixture("csv-ocl", "gabinete", "diagrama-canto.svg");
const CSV_GABINETE = fixture("csv-ocl", "gabinete", "gabinete-prueba-canto.csv");
const ID_1 = `${sha256(PLACA_1)}-1`;
const ID_2 = `${sha256(PLACA_2)}-2`;

const PROYECTO = "7f6d0000-0000-4000-8000-00000000e001";

interface Escenario {
  e: Entorno;
  deps: DepsCortes;
  cookie: string;
  tenantId: string;
  proyecto: string;
  projectId: string;
}

async function sesion(e: Entorno, usuario: { sub: string; tenantId: string } = ANA): Promise<{ cookie: string; tenantId: string }> {
  const res = await postSesion(post("/api/erp/sesion", { accessToken: await e.sim.emitirToken(usuario.sub), tenantId: usuario.tenantId }), e.deps);
  const cookie = cookieDe(res)!;
  const s = await leerSesion(e.deps, cookieDeSesion(cookie));
  return { cookie, tenantId: s!.tenantId };
}

/** Sesión de Ana y un proyecto sin envíos. Cada escenario tiene su lectura memoizada propia. */
async function escenario(opciones: { persistencia?: (ahora: () => number) => Persistence; proyecto?: string } = {}): Promise<Escenario> {
  const e = crearEntorno();
  if (opciones.persistencia) e.deps.persistence = opciones.persistencia(e.ahora);
  const proyecto = opciones.proyecto ?? PROYECTO;
  const { cookie, tenantId } = await sesion(e);
  const projectId = await e.deps.persistence.projects.upsertErpProject(tenantId, { erpProjectId: proyecto, code: "SINTETICO", name: "Caso sintético", deliveryDate: null });
  return { e, deps: { ...e.deps, lecturaDePlacas: crearLecturaMemoizada() }, cookie, tenantId, proyecto, projectId };
}

type SvgDelCaso = { zip: [string, Uint8Array][] } | { suelto: [string, Uint8Array] } | { error: string } | "ausente" | "anterior-a-0003";

/** Un trabajo del proyecto, cargado directo con los repositorios. Avanza el reloj: el último es el más nuevo. */
async function enviar(s: Escenario, svg: SvgDelCaso, opciones: { csv?: Uint8Array; estado?: "success" | "failed"; guardar?: boolean } = {}): Promise<string> {
  const { deps, tenantId, projectId } = s;
  s.e.avanzar(1000);
  const csv = opciones.csv ?? CASO_SINTETICO.csv;
  await deps.persistence.almacen.guardar(tenantId, sha256(csv), csv, "csv");
  const estado = opciones.estado ?? "success";
  const { job } = await deps.persistence.jobs.create(tenantId, {
    envioUuid: randomUUID(),
    projectId,
    status: estado,
    message: estado === "failed" ? "falló" : "listo",
    model: { sha256: "a".repeat(64), version: 1, name: "sintetico-paneles.zip" },
    csv: { sha256: sha256(csv), version: 1, name: "sintetico-listado.csv" },
  });
  if (svg === "anterior-a-0003") return job.id;
  if (svg === "ausente") await deps.persistence.jobs.setSvg(tenantId, job.id, { estado: "ausente" });
  else if ("error" in svg) await deps.persistence.jobs.setSvg(tenantId, job.id, { estado: "error", mensaje: svg.error, sha256: null, nombre: null, version: null });
  else {
    const [nombre, datos] = "zip" in svg ? ["diagrama-placas.zip", crearZip(svg.zip.map(([n, d]) => ({ nombre: n, datos: d })))] : svg.suelto;
    if (opciones.guardar !== false) await deps.persistence.almacen.guardar(tenantId, sha256(datos), datos, "svg");
    await deps.persistence.jobs.setSvg(tenantId, job.id, { estado: "guardado", sha256: sha256(datos), nombre, version: null, mensaje: "Diagrama de placas recibido." });
  }
  return job.id;
}

const DOS_PLACAS: SvgDelCaso = { zip: [["sintetico-placa-1.svg", PLACA_1], ["sintetico-placa-2.svg", PLACA_2]] };

const base = (uuid = PROYECTO) => `/api/erp/proyectos/${uuid}/cortes`;

async function leerCortes(s: Escenario, uuid = s.proyecto, cookie = s.cookie) {
  const res = await getCortes(get(base(uuid), { cookie }), s.deps, uuid);
  return { status: res.status, cuerpo: await res.json() };
}

describe("TR4-40 (R4-40): GET …/cortes", () => {
  it("sin svgPlacas, y un trabajo anterior a 0003: ausente y sin placas", async () => {
    for (const svg of ["ausente", "anterior-a-0003"] as const) {
      const s = await escenario();
      const trabajoUuid = await enviar(s, svg);
      expect(await leerCortes(s)).toEqual({ status: 200, cuerpo: { trabajoUuid, ordenVersion: "orden-propuesto/1", svg: { estado: "ausente" }, placas: [] } });
    }
  });

  it("recepción con error: el mensaje guardado, sin placas", async () => {
    const s = await escenario();
    const trabajoUuid = await enviar(s, { error: "El zip no trae ningún .svg. Volvé a enviar el proyecto desde el ERP." });
    expect((await leerCortes(s)).cuerpo).toEqual({
      trabajoUuid,
      ordenVersion: "orden-propuesto/1",
      svg: { estado: "error", mensaje: "El zip no trae ningún .svg. Volvé a enviar el proyecto desde el ERP." },
      placas: [],
    });
  });

  it("guardado: una placa por .svg, con piezas, códigos del CSV, medidas finales, cortes y orden propuesto", async () => {
    const s = await escenario();
    const trabajoUuid = await enviar(s, DOS_PLACAS);
    const { status, cuerpo } = await leerCortes(s);
    expect(status).toBe(200);
    expect(cuerpo.svg).toEqual({ estado: "guardado" });
    expect(cuerpo.placas.map((p: { placaId: string; posicion: number; nombre: string }) => [p.placaId, p.posicion, p.nombre])).toEqual([
      [ID_1, 1, "sintetico-placa-1"],
      [ID_2, 2, "sintetico-placa-2"],
    ]);
    const [p1, p2] = cuerpo.placas;
    expect(p1).toMatchObject({ lectura: "ok", anchoMm: 2000, altoMm: 1200, material: "Blanco Nature 18", cortesHechos: 0, avisos: [] });
    const prefijo = `erp-${trabajoUuid.replaceAll("-", "").slice(0, 12)}`;
    expect(p1.piezas[0]).toEqual({
      indice: 0, letra: "A", codigo: "0001-01-M01-C01", nombre: "SINTÉTICO C01", qrId: `${prefijo}-c01`, finalesMm: [980, 550, 18],
      x: 0, y: 0, ancho: 980, alto: 550, rotada: false, cortes: ["v:982.0:0.0-1200.0", "h:552.0:0.0-982.0"],
    });
    expect(p1.cortes).toHaveLength(7);
    expect(p1.cortes[0]).toEqual({ corteId: "v:982.0:0.0-1200.0", x1: 982, y1: 0, x2: 982, y2: 1200, eje: "vertical", nivel: 1, largoMm: 1200 });
    expect([...p1.orden].sort()).toEqual(p1.cortes.map((c: { corteId: string }) => c.corteId).sort());
    expect(p1.orden[0]).toBe("v:982.0:0.0-1200.0");
    expect(p2.material).toBe("SINTÉTICO 18");
    expect(p2.piezas.map((q: { codigo: string; qrId: string }) => [q.codigo, q.qrId])).toEqual([
      ["0001-01-M01-C07", `${prefijo}-c07`],
      ["0001-01-M01-C07", `${prefijo}-c07`],
    ]);
  });

  it("el qrId es el mismo que arma el visor (defErp.ts), también con dos códigos que terminan igual", async () => {
    const s = await escenario();
    const filas = new TextDecoder().decode(CASO_SINTETICO.csv).replace("9999-01-M01-C92", "9999-02-M01-C01");
    const csv = texto(filas);
    const trabajoUuid = await enviar(s, DOS_PLACAS, { csv });
    const lectura = leerCsvDelEnvio(csv);
    if (!lectura.ok) throw new Error(lectura.mensaje);
    const def = defDesdeListadoErp({ parts: [] } as never, lectura.listado, { trabajoUuid, nombre: "x" });
    const delVisor = new Map(def.pieceTypes.map((p) => [p.code, p.qrId]));
    const { cuerpo } = await leerCortes(s);
    const piezas = cuerpo.placas.flatMap((p: { piezas: { codigo: string; qrId: string }[] }) => p.piezas);
    expect(piezas.length).toBe(6);
    for (const q of piezas) expect(q.qrId).toBe(delVisor.get(q.codigo));
    expect(delVisor.get("0001-01-M01-C01")).toMatch(/-0001-01-m01-c01$/);
  });

  it("una pieza sin código no lleva nombre, qrId ni medidas finales", async () => {
    const s = await escenario();
    await enviar(s, { suelto: ["placa.svg", PLACA_2] }, { csv: CSV_GABINETE });
    const [placa] = (await leerCortes(s)).cuerpo.placas;
    expect(placa.material).toBeNull();
    expect(placa.piezas[0]).toMatchObject({ letra: "A", codigo: null, nombre: null, qrId: null, finalesMm: null, rotada: false });
    expect(placa.avisos[0]).toMatch(/^No se pudo saber el material de la placa/);
  });

  it("la placa 1 dos veces en el zip: dos placas con placaId …-1 y …-2", async () => {
    const s = await escenario();
    await enviar(s, { zip: [["a.svg", PLACA_1], ["b.svg", PLACA_1]] });
    const sha = sha256(PLACA_1);
    expect((await leerCortes(s)).cuerpo.placas.map((p: { placaId: string }) => p.placaId)).toEqual([`${sha}-1`, `${sha}-2`]);
  });

  it("las posiciones siguen el orden binario de nombres, aunque el zip los traiga en otro; el nombre va sin carpeta ni .svg", async () => {
    const s = await escenario();
    await enviar(s, { zip: [["placas/b.SVG", PLACA_1], ["placas/B.svg", PLACA_2]] });
    expect((await leerCortes(s)).cuerpo.placas.map((p: { nombre: string; placaId: string }) => [p.nombre, p.placaId])).toEqual([
      ["B", `${sha256(PLACA_2)}-1`],
      ["b", `${sha256(PLACA_1)}-2`],
    ]);
  });

  it("un .svg suelto: una sola placa, …-1", async () => {
    const s = await escenario();
    await enviar(s, { suelto: ["placa-unica.svg", PLACA_1] });
    expect((await leerCortes(s)).cuerpo.placas.map((p: { nombre: string; placaId: string }) => [p.nombre, p.placaId])).toEqual([["placa-unica", ID_1]]);
  });

  it("el trabajo dice guardado pero el archivo no está en el almacén: error", async () => {
    const s = await escenario();
    await enviar(s, DOS_PLACAS, { guardar: false });
    expect((await leerCortes(s)).cuerpo).toMatchObject({
      svg: { estado: "error", mensaje: "El diagrama de placas no está guardado. Volvé a enviar el proyecto desde el ERP." },
      placas: [],
    });
  });

  it("A-27: gabinete + diagrama de canto: el canto sale como canto y el total cuenta 1 placa y 10 cortes", async () => {
    const s = await escenario();
    await enviar(s, { zip: [["diagrama-blanco18.svg", GABINETE], ["diagrama-canto.svg", CANTO]] }, { csv: CSV_GABINETE });
    const { placas } = (await leerCortes(s)).cuerpo;
    expect(placas[1]).toEqual({
      placaId: `${sha256(CANTO)}-2`, posicion: 2, nombre: "diagrama-canto", lectura: "canto",
      anchoMm: expect.any(Number), altoMm: expect.any(Number), mensaje: "Diagrama de canto: no es una placa",
    });
    const reales = placas.filter((p: { lectura: string }) => p.lectura === "ok");
    expect(reales).toHaveLength(1);
    expect(reales[0].cortes).toHaveLength(10);
    expect(reales[0].orden).toHaveLength(10);
  });

  it("una placa ilegible sale con su mensaje y no voltea a las demás", async () => {
    const s = await escenario();
    const rota = texto('<?xml version="1.0"?><svg><g id="OCL_PART">');
    await enviar(s, { zip: [["a.svg", PLACA_1], ["rota.svg", rota]] });
    const { placas } = (await leerCortes(s)).cuerpo;
    expect(placas[0].lectura).toBe("ok");
    expect(placas[1]).toEqual({ placaId: `${sha256(rota)}-2`, posicion: 2, nombre: "rota", lectura: "ilegible", mensaje: expect.any(String) });
  });

  it("sin OCL_CUT: cortes null, orden vacío y el aviso", async () => {
    const s = await escenario();
    const sinCortes = texto(new TextDecoder().decode(PLACA_1).replace(/<g id="OCL_CUT">[\s\S]*?<\/g>/, ""));
    await enviar(s, { suelto: ["p.svg", sinCortes] });
    const [placa] = (await leerCortes(s)).cuerpo.placas;
    expect(placa).toMatchObject({ lectura: "ok", cortes: null, orden: [], cortesHechos: 0, avisos: ['El SVG no trae las líneas de corte: exportalo con "mostrar cortes"'] });
    expect(placa.piezas[0].cortes).toEqual([]);
  });

  it("tramos alineados que se tocan: el aviso (A-24)", async () => {
    const s = await escenario();
    const partido = texto(
      new TextDecoder().decode(PLACA_2).replace(
        '<line x1="0.0" y1="78.0" x2="1000.0" y2="78.0"',
        '<line x1="0.0" y1="78.0" x2="500.0" y2="78.0" stroke="#ff00ff" />\n  <line x1="500.0" y1="78.0" x2="1000.0" y2="78.0"',
      ),
    );
    await enviar(s, { suelto: ["p.svg", partido] });
    expect((await leerCortes(s)).cuerpo.placas[0].avisos).toEqual(["Hay cortes alineados que se tocan: podrían ser un solo corte dibujado en partes"]);
  });

  /** La placa 2 con `n` formas de OCL_PART que no se pueden leer y `m` líneas de corte repetidas. */
  const conProblemas = (n: number, m: number) => {
    const curva = '<path d="M 0.0,0.0 C 1.0,1.0 2.0,2.0 3.0,3.0Z" />';
    const linea = '<line x1="406.0" y1="0.0" x2="406.0" y2="78.0" stroke="#ff00ff" />';
    return texto(
      new TextDecoder()
        .decode(PLACA_2)
        .replace('<g id="OCL_PART">', `<g id="OCL_PART">${curva.repeat(n)}`)
        .replace('<g id="OCL_CUT">', `<g id="OCL_CUT">${linea.repeat(m)}`),
    );
  };

  it.each([
    [1, "1 pieza del diagrama no se pudo leer y no se muestra", "1 línea repetida se contó como un solo corte"],
    [2, "2 piezas del diagrama no se pudieron leer y no se muestran", "2 líneas repetidas se contaron como un solo corte"],
  ])("avisos de piezas ilegibles y líneas repetidas, con %i (decisión del equipo: singular)", async (n, piezas, lineas) => {
    const s = await escenario();
    await enviar(s, { suelto: ["p.svg", conProblemas(n, n)] });
    expect((await leerCortes(s)).cuerpo.placas[0].avisos).toEqual([piezas, lineas]);
  });

  it("nunca sirve el SVG crudo", async () => {
    const s = await escenario();
    await enviar(s, DOS_PLACAS);
    const res = await getCortes(get(base(), { cookie: s.cookie }), s.deps, PROYECTO);
    const crudo = await res.text();
    expect(crudo).not.toMatch(/<svg|<path|<line|OCL_/);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("usa el último trabajo success: uno posterior failed no lo tapa; uno posterior success sí", async () => {
    const s = await escenario();
    const primero = await enviar(s, { suelto: ["p.svg", PLACA_1] });
    await enviar(s, DOS_PLACAS, { estado: "failed" });
    expect((await leerCortes(s)).cuerpo).toMatchObject({ trabajoUuid: primero, placas: [{ placaId: ID_1 }] });
    const nuevo = await enviar(s, "ausente");
    expect((await leerCortes(s)).cuerpo).toMatchObject({ trabajoUuid: nuevo, placas: [] });
  });
});

describe("TR4-42 (R4-42): GET …/cortes sin sesión o de otra carpintería", () => {
  it("401 sin sesión; 404 de otra carpintería igual que sin enviar", async () => {
    const s = await escenario();
    await enviar(s, DOS_PLACAS);
    expect((await getCortes(get(base()), s.deps, PROYECTO)).status).toBe(401);
    const carla = await sesion(s.e, CARLA);
    const ajeno = await leerCortes(s, PROYECTO, carla.cookie);
    const sinEnviar = await leerCortes(s, "7f6d0000-0000-4000-8000-00000000e999");
    expect(ajeno).toEqual({ status: 404, cuerpo: { error: "no-encontrado" } });
    expect(sinEnviar).toEqual(ajeno);
    expect(await leerCortes(s, "no-es-uuid")).toEqual(ajeno);
  });
});

describe("TR4-38 (R4-38): lectura memoizada por sha256", () => {
  const contada = (s: Escenario) => {
    const leer = vi.fn((datos: Uint8Array) => leerPlaca(datos));
    s.deps = { ...s.deps, lecturaDePlacas: crearLecturaMemoizada(leer) };
    return leer;
  };

  it("dos GET leen cada SVG una vez; dos placas idénticas, una sola lectura", async () => {
    const s = await escenario();
    const leer = contada(s);
    await enviar(s, { zip: [["a.svg", PLACA_1], ["b.svg", PLACA_1], ["c.svg", PLACA_2]] });
    await leerCortes(s);
    await leerCortes(s);
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("una placa ilegible no se vuelve a leer", async () => {
    const s = await escenario();
    const leer = contada(s);
    await enviar(s, { suelto: ["rota.svg", texto("<svg><g>")] });
    await leerCortes(s);
    expect((await leerCortes(s)).cuerpo.placas[0].lectura).toBe("ilegible");
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("con el archivo ausente del almacén, error aunque el SVG esté en memoria", async () => {
    const s = await escenario();
    const leer = contada(s);
    await enviar(s, { suelto: ["p.svg", PLACA_1] });
    await leerCortes(s);
    await enviar(s, { suelto: ["otra.svg", texto('<?xml version="1.0"?><svg/>')] }, { guardar: false });
    expect((await leerCortes(s)).cuerpo).toMatchObject({ svg: { estado: "error" }, placas: [] });
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("hasta 100 entradas: al pasarse descarta la menos usada", () => {
    const leer = vi.fn((datos: Uint8Array) => leerPlaca(datos));
    const lectura = crearLecturaMemoizada(leer);
    const nada = new Uint8Array();
    for (let i = 0; i < 100; i++) lectura(`s${i}`, nada);
    lectura("s0", nada); // la usa: la menos usada pasa a ser s1
    expect(leer).toHaveBeenCalledTimes(100);
    lectura("s100", nada);
    lectura("s0", nada);
    expect(leer).toHaveBeenCalledTimes(101);
    lectura("s1", nada);
    expect(leer).toHaveBeenCalledTimes(102);
  });
});

// --- Estado de una placa y eventos ---

const C = {
  v982: "v:982.0:0.0-1200.0",
  h552: "h:552.0:0.0-982.0",
  h856: "h:856.0:0.0-982.0",
  v602: "v:602.0:552.0-856.0",
};

async function leerEstado(s: Escenario, placaId = ID_1, cookie = s.cookie, uuid = s.proyecto) {
  const res = await getPlaca(get(`${base(uuid)}/${placaId}`, { cookie }), s.deps, uuid, placaId);
  return { status: res.status, cuerpo: await res.json() };
}

async function accion(s: Escenario, cuerpo: unknown, opciones: { placaId?: string; cookie?: string; origin?: string | null; uuid?: string } = {}) {
  const { placaId = ID_1, cookie = s.cookie, uuid = s.proyecto } = opciones;
  const res = await postEvento(post(`${base(uuid)}/${placaId}/eventos`, cuerpo, { cookie, origin: opciones.origin }), s.deps, uuid, placaId);
  return { status: res.status, cuerpo: await res.json() };
}

/** Escenario con las dos placas sintéticas ya enviadas. `m` marca y `d` desmarca un corte de la placa 1. */
async function enviado(opciones: Parameters<typeof escenario>[0] = {}, svg: SvgDelCaso = DOS_PLACAS) {
  const s = await escenario(opciones);
  const trabajoUuid = await enviar(s, svg);
  const m = (corteId: string, extra: object = {}) => accion(s, { accion: "marcar", trabajoUuid, corteId, ...extra });
  const d = (corteId: string, extra: object = {}) => accion(s, { accion: "desmarcar", trabajoUuid, corteId, ...extra });
  return { s, trabajoUuid, m, d };
}

const hechos = (cuerpo: { hechos: { corteId: string }[] }) => cuerpo.hechos.map((h) => h.corteId);
const eventos = (s: Escenario, trabajoUuid: string) => s.deps.persistence.cutEvents.list(s.tenantId, trabajoUuid, { sha256: sha256(PLACA_1), posicion: 1 });

describe("TR4-41 (R4-41): estado de una placa y eventos", () => {
  it("sin eventos: seq 0, nada hecho y registro vacío", async () => {
    const { s, trabajoUuid } = await enviado();
    expect(await leerEstado(s)).toEqual({ status: 200, cuerpo: { trabajoUuid, placaId: ID_1, seq: 0, hechos: [], registro: [] } });
  });

  it("se marca cualquier corte en cualquier orden, y el listado lo cuenta en cortesHechos", async () => {
    const { s, m } = await enviado();
    const r = await m(C.v602, { nombre: "Ana" });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ seq: 1, placaId: ID_1 });
    expect(r.cuerpo.hechos).toEqual([{ corteId: C.v602, usuario: "Ana", en: expect.stringMatching(/^2026-11-20T/) }]);
    await m(C.v982);
    expect(hechos((await leerEstado(s)).cuerpo)).toEqual([C.v602, C.v982]);
    const { placas } = (await leerCortes(s)).cuerpo;
    expect(placas.map((p: { cortesHechos: number }) => p.cortesHechos)).toEqual([2, 0]);
  });

  it("marcar un hecho, desmarcar uno sin hacer y reiniciar sin hechos: 200 sin evento nuevo", async () => {
    const { s, trabajoUuid, m, d } = await enviado();
    expect(await d(C.v982)).toMatchObject({ status: 200, cuerpo: { seq: 0 } });
    expect(await accion(s, { accion: "reiniciar", trabajoUuid, base: 0 })).toMatchObject({ status: 200, cuerpo: { seq: 0 } });
    await m(C.v982);
    expect(await m(C.v982)).toMatchObject({ status: 200, cuerpo: { seq: 1 } });
    expect(await eventos(s, trabajoUuid)).toHaveLength(1);
  });

  it("desmarcar, deshacer (la marca vigente más nueva) y reiniciar; el registro, más nuevo primero", async () => {
    const { s, trabajoUuid, m, d } = await enviado();
    await m(C.v982); // 1
    await m(C.h552); // 2
    await m(C.h856); // 3
    expect((await d(C.h856)).cuerpo).toMatchObject({ seq: 4 }); // 4
    const des = await accion(s, { accion: "deshacer", trabajoUuid, base: 4 }); // 5: la más nueva vigente es h552
    expect(des.status).toBe(200);
    expect(hechos(des.cuerpo)).toEqual([C.v982]);
    const rei = await accion(s, { accion: "reiniciar", trabajoUuid, base: 5 }); // 6
    expect(rei.cuerpo).toMatchObject({ seq: 6, hechos: [] });
    expect(rei.cuerpo.registro.map((x: { seq: number; tipo: string; corteId: string | null }) => [x.seq, x.tipo, x.corteId])).toEqual([
      [6, "reinicio", null],
      [5, "deshecho", C.h552],
      [4, "deshecho", C.h856],
      [3, "hecho", C.h856],
      [2, "hecho", C.h552],
      [1, "hecho", C.v982],
    ]);
  });

  it("el registro trae hasta 200 eventos", async () => {
    const { s, trabajoUuid } = await enviado();
    const placa = { sha256: sha256(PLACA_1), posicion: 1 };
    for (let seq = 0; seq < 201; seq++) {
      await s.deps.persistence.cutEvents.append(s.tenantId, trabajoUuid, placa, seq, { tipo: seq % 2 ? "deshecho" : "hecho", corteId: C.v982, erpUsuario: ANA.sub, nombre: null });
    }
    const { cuerpo } = await leerEstado(s);
    expect(cuerpo.seq).toBe(201);
    expect(cuerpo.registro).toHaveLength(200);
    expect([cuerpo.registro[0].seq, cuerpo.registro[199].seq]).toEqual([201, 2]);
  });

  it("base: marcar y desmarcar la ignoran; deshacer y reiniciar la exigen", async () => {
    const { s, trabajoUuid, m, d } = await enviado();
    expect((await m(C.v982)).status).toBe(200);
    expect((await m(C.h552, { base: 99 })).status).toBe(200);
    expect((await d(C.h552, { base: "x" })).status).toBe(200);
    for (const accionConBase of ["deshacer", "reiniciar"]) {
      for (const extra of [{}, { base: -1 }, { base: 1.5 }, { base: "3" }, { base: null }]) {
        expect(await accion(s, { accion: accionConBase, trabajoUuid, ...extra })).toMatchObject({ status: 400, cuerpo: { error: "pedido-invalido" } });
      }
    }
    expect(await eventos(s, trabajoUuid)).toHaveLength(3);
  });

  it("409 desactualizado con el estado; 409 nada-que-deshacer; se mira primero desactualizado", async () => {
    const { s, trabajoUuid, m, d } = await enviado();
    expect(await accion(s, { accion: "deshacer", trabajoUuid, base: 7 })).toMatchObject({ status: 409, cuerpo: { error: "desactualizado", estado: { seq: 0 } } });
    expect(await accion(s, { accion: "deshacer", trabajoUuid, base: 0 })).toMatchObject({ status: 409, cuerpo: { error: "nada-que-deshacer", estado: { seq: 0 } } });
    await m(C.v982);
    await d(C.v982);
    expect(await accion(s, { accion: "deshacer", trabajoUuid, base: 2 })).toMatchObject({ status: 409, cuerpo: { error: "nada-que-deshacer", estado: { seq: 2, hechos: [] } } });
  });

  it.each([
    ["acción desconocida", { accion: "borrar" }],
    ["sin acción", {}],
    ["trabajoUuid que no es UUID", { accion: "marcar", trabajoUuid: "x", corteId: C.v982 }],
    ["sin trabajoUuid", { accion: "marcar", trabajoUuid: undefined, corteId: C.v982 }],
    ["marcar sin corteId", { accion: "marcar" }],
    ["desmarcar sin corteId", { accion: "desmarcar" }],
    ["corteId que no es de la placa", { accion: "marcar", corteId: "v:406.0:0.0-78.0" }],
    ["nombre de 61 caracteres", { accion: "marcar", corteId: C.v982, nombre: "n".repeat(61) }],
    ["nombre que no es texto", { accion: "marcar", corteId: C.v982, nombre: 5 }],
    ["cuerpo de más de 4 KB", { accion: "marcar", corteId: C.v982, relleno: "x".repeat(4097) }],
  ])("400: %s", async (_caso, cuerpo) => {
    const { s, trabajoUuid } = await enviado();
    expect(await accion(s, { trabajoUuid, ...cuerpo })).toMatchObject({ status: 400, cuerpo: { error: "pedido-invalido" } });
    expect(await eventos(s, trabajoUuid)).toHaveLength(0);
  });

  it("400: cuerpo que no es un objeto JSON", async () => {
    const { s } = await enviado();
    expect((await accion(s, [1, 2])).status).toBe(400);
  });

  it("nombre: se quitan los caracteres de control y los espacios antes de medir; vacío es sin nombre", async () => {
    const { s, m } = await enviado();
    await m(C.v982, { nombre: "  Ana\u0007\n  " });
    await m(C.h552, { nombre: `\u0000 ${"ñ".repeat(60)} ` });
    await m(C.h856, { nombre: "  \t " });
    const { cuerpo } = await leerEstado(s);
    expect(cuerpo.hechos.map((h: { usuario: string }) => h.usuario)).toEqual(["Ana", "ñ".repeat(60), `Usuario del ERP ···${ANA.sub.slice(-4)}`]);
  });

  it("404 no-encontrado: placaId mal formado, de otra posición o fuera de rango, y trabajo sin diagrama", async () => {
    const { s, trabajoUuid } = await enviado();
    const sha = sha256(PLACA_1);
    for (const placaId of ["no-es-placa-id", sha, `${sha}-0`, `${sha}-2`, `${sha}-3`, `${sha.toUpperCase()}-1`]) {
      const esperado = { status: 404, cuerpo: { error: "no-encontrado" } };
      expect(await leerEstado(s, placaId)).toEqual(esperado);
      expect(await accion(s, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { placaId })).toEqual(esperado);
    }
    await enviar(s, "ausente");
    expect(await leerEstado(s)).toEqual({ status: 404, cuerpo: { error: "no-encontrado" } });
  });

  it("dos placas idénticas: cada posición lleva sus checks", async () => {
    const { s, trabajoUuid } = await enviado({}, { zip: [["a.svg", PLACA_1], ["b.svg", PLACA_1]] });
    const segunda = `${sha256(PLACA_1)}-2`;
    expect((await accion(s, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { placaId: segunda })).status).toBe(200);
    expect((await leerEstado(s, ID_1)).cuerpo.seq).toBe(0);
    expect((await leerEstado(s, segunda)).cuerpo.seq).toBe(1);
    expect((await leerCortes(s)).cuerpo.placas.map((p: { cortesHechos: number }) => p.cortesHechos)).toEqual([0, 1]);
  });

  it("A-27: el placaId de un diagrama de canto da 404 no-es-placa en el GET y en el POST", async () => {
    const { s, trabajoUuid } = await enviado({}, { zip: [["diagrama-blanco18.svg", GABINETE], ["diagrama-canto.svg", CANTO]] });
    const placaId = `${sha256(CANTO)}-2`;
    const esperado = { status: 404, cuerpo: { error: "no-es-placa" } };
    expect(await leerEstado(s, placaId)).toEqual(esperado);
    expect(await accion(s, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { placaId })).toEqual(esperado);
    expect(await accion(s, { accion: "reiniciar", trabajoUuid, base: 0 }, { placaId })).toEqual(esperado);
  });

  it("una placa ilegible tiene estado, pero no cortes que marcar", async () => {
    const rota = texto("<svg><g>");
    const { s, trabajoUuid } = await enviado({}, { suelto: ["rota.svg", rota] });
    const placaId = `${sha256(rota)}-1`;
    expect(await leerEstado(s, placaId)).toMatchObject({ status: 200, cuerpo: { seq: 0 } });
    expect((await accion(s, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { placaId })).status).toBe(400);
  });
});

describe("TR4-42 (R4-42): estado y eventos sin sesión, de otra carpintería o desde otro origen", () => {
  it("401 sin sesión; 404 de otra carpintería igual que sin enviar", async () => {
    const { s, trabajoUuid } = await enviado();
    const cuerpo = { accion: "marcar", trabajoUuid, corteId: C.v982 };
    expect((await leerEstado(s, ID_1, "")).status).toBe(401);
    expect((await accion(s, cuerpo, { cookie: "" })).status).toBe(401);
    const carla = await sesion(s.e, CARLA);
    const sinEnviar = "7f6d0000-0000-4000-8000-00000000e999";
    const esperado = { status: 404, cuerpo: { error: "no-encontrado" } };
    expect(await leerEstado(s, ID_1, carla.cookie)).toEqual(esperado);
    expect(await leerEstado(s, ID_1, s.cookie, sinEnviar)).toEqual(esperado);
    expect(await accion(s, cuerpo, { cookie: carla.cookie })).toEqual(esperado);
    expect(await accion(s, cuerpo, { uuid: sinEnviar })).toEqual(esperado);
    expect(await eventos(s, trabajoUuid)).toHaveLength(0);
  });

  it("403 con Origin ajeno o ausente, sin evento", async () => {
    const { s, trabajoUuid } = await enviado();
    for (const origin of ["https://otro.example", null]) {
      expect(await accion(s, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { origin })).toEqual({ status: 403, cuerpo: { error: "origen" } });
    }
    expect(await eventos(s, trabajoUuid)).toHaveLength(0);
  });
});

describe("TR4-43 (R4-43): quién cortó sale de la sesión", () => {
  it("un erpUsuario del cuerpo se ignora y el sub completo no sale en ninguna respuesta", async () => {
    const { s, trabajoUuid, m } = await enviado();
    const r1 = await m(C.v982, { erpUsuario: "otro-sub" });
    expect((await eventos(s, trabajoUuid))[0].erpUsuario).toBe(ANA.sub);
    const bruno = await sesion(s.e, BRUNO);
    const r2 = await accion(s, { accion: "marcar", trabajoUuid, corteId: C.h552, nombre: "Bru" }, { cookie: bruno.cookie });
    expect(r2.cuerpo.hechos.map((h: { usuario: string }) => h.usuario)).toEqual([`Usuario del ERP ···${ANA.sub.slice(-4)}`, "Bru"]);
    const r3 = await accion(s, { accion: "deshacer", trabajoUuid, base: 99 });
    const r4 = await leerEstado(s);
    const r5 = await leerCortes(s);
    const todo = JSON.stringify([r1, r2, r3, r4, r5]);
    expect(todo).not.toContain(ANA.sub);
    expect(todo).not.toContain(BRUNO.sub);
    expect(todo).not.toContain("otro-sub");
  });
});

describe("TR4-37 (R4-37): envío nuevo mientras se corta", () => {
  it("POST con el trabajoUuid anterior: 404 envio-nuevo y ningún evento, aunque el envío nuevo traiga el mismo .svg", async () => {
    const { s, trabajoUuid: viejo, m } = await enviado();
    await m(C.v982);
    const nuevo = await enviar(s, DOS_PLACAS);
    const esperado = { status: 404, cuerpo: { error: "envio-nuevo" } };
    expect(await m(C.h552)).toEqual(esperado);
    expect(await accion(s, { accion: "reiniciar", trabajoUuid: viejo, base: 1 })).toEqual(esperado);
    // Se comprueba antes que la placa.
    expect(await accion(s, { accion: "marcar", trabajoUuid: viejo, corteId: C.v982 }, { placaId: "nada" })).toEqual(esperado);
    expect(await eventos(s, viejo)).toHaveLength(1);
    expect(await eventos(s, nuevo)).toHaveLength(0);
    expect((await leerEstado(s)).cuerpo).toMatchObject({ trabajoUuid: nuevo, seq: 0 });
  });

  it("el trabajoUuid se acepta en mayúsculas", async () => {
    const { s, trabajoUuid } = await enviado();
    expect((await accion(s, { accion: "marcar", trabajoUuid: trabajoUuid.toUpperCase(), corteId: C.v982 })).status).toBe(200);
  });
});

describe("TR4-38 (R4-38): también el GET y el POST de una placa usan la lectura memoizada", () => {
  it("dos GET y un POST leen cada SVG una vez", async () => {
    const leer = vi.fn((datos: Uint8Array) => leerPlaca(datos));
    const { s, m } = await enviado();
    s.deps = { ...s.deps, lecturaDePlacas: crearLecturaMemoizada(leer) };
    await leerEstado(s);
    await m(C.v982);
    expect(leer).toHaveBeenCalledTimes(1); // solo la placa pedida
    await leerCortes(s);
    await leerCortes(s);
    expect(leer).toHaveBeenCalledTimes(2); // la otra, una vez
  });
});

// --- Concurrencia: memoria y PostgreSQL ---

/** Hace que las dos primeras lecturas de eventos terminen antes de que cualquiera de las dos siga: las dos ven lo mismo. */
function conLecturasSimultaneas(p: Persistence): Persistence {
  let llegadas = 0;
  let soltar = () => {};
  const ambas = new Promise<void>((resolve) => (soltar = resolve));
  return {
    ...p,
    cutEvents: {
      append: (...a) => p.cutEvents.append(...a),
      list: async (...a) => {
        const r = await p.cutEvents.list(...a);
        if (++llegadas === 2) soltar();
        if (llegadas <= 2) await ambas;
        return r;
      },
    },
  };
}

function casosDeConcurrencia(crear: () => Parameters<typeof escenario>[0]) {
  const preparar = async () => {
    const r = await enviado({ ...crear(), proyecto: randomUUID() });
    return { ...r, original: r.s.deps.persistence };
  };

  it("dos marcar simultáneos de cortes distintos: 200 los dos, seq 1 y 2", async () => {
    const { s, trabajoUuid, m, original } = await preparar();
    s.deps = { ...s.deps, persistence: conLecturasSimultaneas(original) };
    const rs = await Promise.all([m(C.v982), m(C.h552)]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const guardados = await eventos(s, trabajoUuid);
    expect(guardados.map((e) => e.seq)).toEqual([1, 2]);
    expect(guardados.map((e) => e.corteId).sort()).toEqual([C.h552, C.v982]);
  });

  it("dos marcar simultáneos del mismo corte: 200 los dos y un solo evento", async () => {
    const { s, trabajoUuid, m, original } = await preparar();
    s.deps = { ...s.deps, persistence: conLecturasSimultaneas(original) };
    const rs = await Promise.all([m(C.v982), m(C.v982)]);
    expect(rs.map((r) => [r.status, r.cuerpo.seq])).toEqual([[200, 1], [200, 1]]);
    expect(await eventos(s, trabajoUuid)).toHaveLength(1);
  });

  it("deshacer y reiniciar con base vieja: 409 con el estado actual", async () => {
    const { s, trabajoUuid, m } = await preparar();
    await m(C.v982);
    await m(C.h552);
    for (const a of ["deshacer", "reiniciar"]) {
      const r = await accion(s, { accion: a, trabajoUuid, base: 1 });
      expect(r).toMatchObject({ status: 409, cuerpo: { error: "desactualizado", estado: { seq: 2 } } });
      expect(hechos(r.cuerpo.estado)).toEqual([C.v982, C.h552]);
    }
    expect(await eventos(s, trabajoUuid)).toHaveLength(2);
  });

  it("deshacer que pierde la carrera (base buena al leer): 409 desactualizado, sin evento propio", async () => {
    const { s, trabajoUuid, m, original } = await preparar();
    await m(C.v982);
    s.deps = { ...s.deps, persistence: conLecturasSimultaneas(original) };
    const [d, otro] = await Promise.all([accion(s, { accion: "deshacer", trabajoUuid, base: 1 }), accion(s, { accion: "reiniciar", trabajoUuid, base: 1 })]);
    expect([d.status, otro.status].sort()).toEqual([200, 409]);
    expect([d, otro].find((r) => r.status === 409)!.cuerpo).toMatchObject({ error: "desactualizado", estado: { seq: 2 } });
    expect(await eventos(s, trabajoUuid)).toHaveLength(2);
  });

  it("un repositorio que siempre choca: 503 ocupado después de 5 intentos", async () => {
    const { s, m, d, original } = await preparar();
    const append = vi.fn(async () => {
      throw new SecuenciaDeCortesDesactualizadaError(0);
    });
    await m(C.h552);
    s.deps = { ...s.deps, persistence: { ...original, cutEvents: { list: (...a) => original.cutEvents.list(...a), append } } };
    expect(await m(C.v982)).toEqual({ status: 503, cuerpo: { error: "ocupado" } });
    expect(append).toHaveBeenCalledTimes(5);
    append.mockClear();
    expect((await d(C.h552)).status).toBe(503);
    expect(append).toHaveBeenCalledTimes(5);
  });
}

describe("TR4-36 (R4-36): concurrencia, memoria", () => {
  casosDeConcurrencia(() => ({}));
});

describe.skipIf(!TEST_DATABASE_URL)("TR4-36 (R4-36): concurrencia, PostgreSQL", () => {
  let esquema: TestSchema;
  beforeAll(async () => {
    esquema = await createTestSchema({ migrate: true });
  });
  afterAll(async () => {
    await esquema?.drop();
  });
  casosDeConcurrencia(() => ({ persistencia: (ahora) => createSqlPersistence(esquema.db, { now: () => new Date(ahora()) }) }));
});

describe("R4-40 y R4-41: las rutas de Next", () => {
  it("pasan el pedido, el uuid y el placaId a su función", async () => {
    const { s, trabajoUuid } = await enviado();
    vi.doMock("@/server/integracion/deps", () => ({ conDeps: (manejar: (deps: DepsCortes) => Promise<Response>) => manejar(s.deps) }));
    const listado = await import("@/app/api/erp/proyectos/[uuid]/cortes/route");
    const placa = await import("@/app/api/erp/proyectos/[uuid]/cortes/[placaId]/route");
    const evento = await import("@/app/api/erp/proyectos/[uuid]/cortes/[placaId]/eventos/route");
    const params = Promise.resolve({ uuid: s.proyecto, placaId: ID_1 });
    const ruta = `${base(s.proyecto)}/${ID_1}`;

    const r1 = await listado.GET(get(base(s.proyecto), { cookie: s.cookie }), { params });
    expect((await r1.json()).placas).toHaveLength(2);
    const r2 = await evento.POST(post(`${ruta}/eventos`, { accion: "marcar", trabajoUuid, corteId: C.v982 }, { cookie: s.cookie }), { params });
    expect(r2.status).toBe(200);
    const r3 = await placa.GET(get(ruta, { cookie: s.cookie }), { params });
    expect(await r3.json()).toMatchObject({ placaId: ID_1, seq: 1 });
    vi.doUnmock("@/server/integracion/deps");
  });
});
