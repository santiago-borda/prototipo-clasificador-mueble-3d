// R4-E (docs/spec-r4-seccion-de-cortes.md §5.6): la API de cortes. Funciones de Request a Response, como api.ts; las
// rutas de src/app/api/erp/proyectos/[uuid]/cortes/ solo las arman. Solo números y textos: el SVG crudo no sale.
//
// Todo parte de `trabajoConModelo`: sesión → carpintería → proyecto → último trabajo `success`. El diagrama se lee
// SIEMPRE del almacén de esa carpintería; lo único memoizado es el resultado de `leerPlaca` por sha256 (D-R4-4).

import { asignarCodigos, codigosDelListado, filasParaPlaca, qrIdErp } from "@/lib/cortes/codigos";
import { cortesDePieza, objetivoDeshacer, plegarEventos } from "@/lib/cortes/estado";
import { ORDEN_VERSION, ordenarCortes } from "@/lib/cortes/orden";
import { esDiagramaCanto, leerPlaca, leerPlacaId, tramosContiguos } from "@/lib/cortes/placa";
import { PARAMETROS_POR_DEFECTO, type EventoCorte, type FilaParaPlaca, type LecturaPlaca, type RefPlaca } from "@/lib/cortes/tipos";
import { leerCsvDelEnvio, type PiezaDelListado } from "@/lib/csv-ocl/envio";
import { normalizarUuid, UUID } from "@/lib/erp/protocolo";
import { SecuenciaDeCortesDesactualizadaError, type Job } from "@/persistence/ports";
import { trabajoConModelo } from "./api";
import { cookieDeSesion, cuerpoJson, mismoOrigen, respuestaJson } from "./http";
import { leerSesion, type DepsIntegracion } from "./sesion";
import { abrirSvgPlacas, FIN_MENSAJE_SVG, type PlacaDelEnvio } from "./svgPlacas";

// --- Lectura memoizada (D-R4-4) ---

export const MAX_LECTURAS_MEMOIZADAS = 100;

export type LecturaDePlacas = (sha256: string, datos: Uint8Array) => LecturaPlaca;

/**
 * `leerPlaca` es pura: el mismo sha256 da siempre lo mismo, así que no hay nada que invalidar y también se guarda una
 * placa ilegible. Hasta 100 entradas; se descarta la menos usada (el `Map` conserva el orden de inserción).
 */
export function crearLecturaMemoizada(leer: (datos: Uint8Array) => LecturaPlaca = leerPlaca): LecturaDePlacas {
  const memoria = new Map<string, LecturaPlaca>();
  return (sha256, datos) => {
    let lectura = memoria.get(sha256);
    if (lectura) memoria.delete(sha256);
    else lectura = leer(datos);
    memoria.set(sha256, lectura);
    if (memoria.size > MAX_LECTURAS_MEMOIZADAS) memoria.delete(memoria.keys().next().value as string);
    return lectura;
  };
}

const lecturaDelProceso = crearLecturaMemoizada();

export interface DepsCortes extends DepsIntegracion {
  /** Para contar lecturas en las pruebas; por defecto, la del proceso. */
  lecturaDePlacas?: LecturaDePlacas;
}

const leer = (deps: DepsCortes, placa: PlacaDelEnvio) => (deps.lecturaDePlacas ?? lecturaDelProceso)(placa.sha256, placa.datos);

// --- El diagrama guardado del trabajo ---

type Diagrama = { estado: "ausente" } | { estado: "error"; mensaje: string } | { estado: "guardado"; placas: PlacaDelEnvio[] };

async function abrirDiagrama(deps: DepsCortes, tenantId: string, jobId: string): Promise<Diagrama> {
  const svg = await deps.persistence.jobs.getSvg(tenantId, jobId);
  if (svg.estado === "ausente") return { estado: "ausente" };
  if (svg.estado === "error") return { estado: "error", mensaje: svg.mensaje };
  const archivo = await deps.persistence.almacen.leer(tenantId, svg.sha256);
  // P. ej. se cambió FILE_STORE después del envío.
  if (!archivo) return { estado: "error", mensaje: `El diagrama de placas no está guardado. ${FIN_MENSAJE_SVG}` };
  const apertura = abrirSvgPlacas(archivo, { maxBytes: deps.config.svgMaxBytes, nombre: svg.nombre });
  // La recepción ya lo abrió: solo pasa si después se bajó ERP_SVG_MAX_BYTES.
  if (!apertura.ok) return { estado: "error", mensaje: `El diagrama de placas guardado no se puede abrir (${apertura.motivo}). ${FIN_MENSAJE_SVG}` };
  return { estado: "guardado", placas: apertura.placas };
}

// --- El listado del trabajo ---

interface Listado {
  filas: FilaParaPlaca[];
  porCodigo: Map<string, PiezaDelListado>;
  codigos: string[];
}

/** El listado del CSV guardado, con los mismos 404 que `/listado`. */
async function listadoDe(deps: DepsCortes, tenantId: string, job: Job): Promise<{ ok: true; listado: Listado } | { ok: false; respuesta: Response }> {
  const csv = await deps.persistence.almacen.leer(tenantId, job.csv.sha256);
  if (!csv) return { ok: false, respuesta: respuestaJson({ error: "no-encontrado" }, 404) };
  const lectura = leerCsvDelEnvio(csv);
  if (!lectura.ok) return { ok: false, respuesta: respuestaJson({ error: "sin-listado", trabajoUuid: job.id }, 404) };
  const { pieces, piezas } = lectura.listado;
  return {
    ok: true,
    listado: { filas: filasParaPlaca(pieces), porCodigo: new Map(piezas.map((p) => [p.codigo, p])), codigos: codigosDelListado(piezas) },
  };
}

// --- Cómo sale una placa ---

const nombreDePlaca = (ruta: string) => ruta.slice(ruta.lastIndexOf("/") + 1).replace(/\.svg$/i, "");

const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

function avisosDeGeometria(lectura: Extract<LecturaPlaca, { ok: true }>): string[] {
  const { cortes, piezasIlegibles, cortesUnificados } = lectura;
  const avisos: string[] = [];
  if (cortes === null) avisos.push('El SVG no trae las líneas de corte: exportalo con "mostrar cortes"');
  else if (tramosContiguos(cortes, PARAMETROS_POR_DEFECTO.toleranciaContactoMm).length > 0) {
    avisos.push("Hay cortes alineados que se tocan: podrían ser un solo corte dibujado en partes");
  }
  if (piezasIlegibles > 0) {
    avisos.push(plural(piezasIlegibles, "pieza del diagrama no se pudo leer y no se muestra", "piezas del diagrama no se pudieron leer y no se muestran"));
  }
  if (cortesUnificados > 0) {
    avisos.push(plural(cortesUnificados, "línea repetida se contó como un solo corte", "líneas repetidas se contaron como un solo corte"));
  }
  return avisos;
}

function vistaDePlaca(placa: PlacaDelEnvio, lectura: LecturaPlaca, listado: Listado, trabajoUuid: string, eventos: readonly EventoCorte[]) {
  const comun = { placaId: placa.placaId, posicion: placa.posicion, nombre: nombreDePlaca(placa.nombre) };
  if (!lectura.ok) return { ...comun, lectura: "ilegible", mensaje: lectura.mensaje };
  const { anchoMm, altoMm } = lectura;
  if (esDiagramaCanto(lectura)) return { ...comun, lectura: "canto", anchoMm, altoMm, mensaje: "Diagrama de canto: no es una placa" };

  const asignacion = asignarCodigos(lectura, listado.filas, PARAMETROS_POR_DEFECTO.toleranciaPiezaMm);
  const cortes = lectura.cortes ?? [];
  const { hechos } = plegarEventos(eventos);
  const piezas = asignacion.piezas.map((p) => {
    // A-23: las medidas finales del CSV, L × A, también con la pieza rotada.
    const fila = p.codigo === null ? undefined : listado.porCodigo.get(p.codigo);
    return {
      indice: p.indice,
      letra: p.letra,
      codigo: p.codigo,
      nombre: fila?.nombre ?? null,
      qrId: p.codigo === null ? null : qrIdErp(trabajoUuid, p.codigo, listado.codigos),
      finalesMm: fila ? [fila.largoMm, fila.anchoMm, fila.espesorMm] : null,
      x: p.x,
      y: p.y,
      ancho: p.ancho,
      alto: p.alto,
      rotada: p.rotada,
      cortes: cortesDePieza(p, cortes, PARAMETROS_POR_DEFECTO.toleranciaContactoMm),
    };
  });
  return {
    ...comun,
    lectura: "ok",
    anchoMm,
    altoMm,
    material: asignacion.material,
    cortesHechos: cortes.filter((c) => Object.hasOwn(hechos, c.corteId)).length,
    piezas,
    cortes: lectura.cortes,
    orden: ordenarCortes(cortes),
    avisos: [...avisosDeGeometria(lectura), ...asignacion.avisos],
  };
}

// --- Rutas ---

/** GET /api/erp/proyectos/{uuid}/cortes: las placas del último trabajo `success`. */
export async function getCortes(request: Request, deps: DepsCortes, proyectoUuid: string): Promise<Response> {
  const t = await trabajoConModelo(request, deps, proyectoUuid);
  if (!t.ok) return t.respuesta;
  const { tenantId, job } = t;
  const diagrama = await abrirDiagrama(deps, tenantId, job.id);
  const cabecera = { trabajoUuid: job.id, ordenVersion: ORDEN_VERSION };
  if (diagrama.estado !== "guardado") return respuestaJson({ ...cabecera, svg: diagrama, placas: [] });
  const l = await listadoDe(deps, tenantId, job);
  if (!l.ok) return l.respuesta;
  const placas = await Promise.all(
    diagrama.placas.map(async (p) => {
      const eventos = await deps.persistence.cutEvents.list(tenantId, job.id, { sha256: p.sha256, posicion: p.posicion });
      return vistaDePlaca(p, leer(deps, p), l.listado, job.id, eventos);
    }),
  );
  return respuestaJson({ ...cabecera, svg: { estado: "guardado" }, placas });
}

// --- Estado de una placa y eventos ---

/** La placa pedida dentro del trabajo: existe si el `.svg` de esa posición tiene ese sha256. */
async function placaPedida(
  deps: DepsCortes,
  tenantId: string,
  jobId: string,
  placaId: string,
): Promise<{ ok: true; ref: RefPlaca; lectura: LecturaPlaca } | { ok: false; respuesta: Response }> {
  const noEncontrada = { ok: false as const, respuesta: respuestaJson({ error: "no-encontrado" }, 404) };
  const ref = leerPlacaId(placaId);
  if (!ref) return noEncontrada;
  const diagrama = await abrirDiagrama(deps, tenantId, jobId);
  if (diagrama.estado !== "guardado") return noEncontrada;
  const placa = diagrama.placas[ref.posicion - 1];
  if (placa?.sha256 !== ref.sha256) return noEncontrada;
  const lectura = leer(deps, placa);
  if (lectura.ok && esDiagramaCanto(lectura)) return { ok: false, respuesta: respuestaJson({ error: "no-es-placa" }, 404) };
  return { ok: true, ref, lectura };
}

export const REGISTRO_MAX_EVENTOS = 200;

/** El nombre visible o, sin él, los últimos 4 del `sub`: el `sub` completo no sale de la API. */
const usuarioVisible = (quien: { nombre: string | null; erpUsuario: string }) => quien.nombre ?? `Usuario del ERP ···${quien.erpUsuario.slice(-4)}`;

function estadoDe(trabajoUuid: string, placaId: string, eventos: readonly EventoCorte[]) {
  const estado = plegarEventos(eventos);
  return {
    trabajoUuid,
    placaId,
    seq: estado.seq,
    hechos: Object.entries(estado.hechos).map(([corteId, marca]) => ({ corteId, usuario: usuarioVisible(marca), en: marca.en })),
    registro: [...eventos]
      .reverse()
      .slice(0, REGISTRO_MAX_EVENTOS)
      .map((e) => ({ seq: e.seq, tipo: e.tipo, corteId: e.corteId, usuario: usuarioVisible(e), en: e.en })),
  };
}

/** GET /api/erp/proyectos/{uuid}/cortes/{placaId}: qué está cortado y el registro. */
export async function getPlaca(request: Request, deps: DepsCortes, proyectoUuid: string, placaId: string): Promise<Response> {
  const t = await trabajoConModelo(request, deps, proyectoUuid);
  if (!t.ok) return t.respuesta;
  const { tenantId, job } = t;
  const p = await placaPedida(deps, tenantId, job.id, placaId);
  if (!p.ok) return p.respuesta;
  return respuestaJson(estadoDe(job.id, placaId, await deps.persistence.cutEvents.list(tenantId, job.id, p.ref)));
}

export const CUERPO_MAX_EVENTO_BYTES = 4 * 1024;
export const NOMBRE_MAX_CARACTERES = 60;
/** `marcar` y `desmarcar` releen y reintentan si otro escribió en el medio (D-R4-3). */
const INTENTOS_DE_MARCA = 5;

type Pedido = { trabajoUuid: string; nombre: string | null } & (
  | { accion: "marcar" | "desmarcar"; corteId: string }
  | { accion: "deshacer" | "reiniciar"; base: number }
);

/** El cuerpo del POST según la tabla del §5.6, o null (400). */
function leerPedido(cuerpo: Record<string, unknown> | null): Pedido | null {
  if (!cuerpo) return null;
  const { accion, trabajoUuid, corteId, base, nombre = null } = cuerpo;
  if (typeof trabajoUuid !== "string" || !UUID.test(trabajoUuid)) return null;
  if (nombre !== null && typeof nombre !== "string") return null;
  const limpio = (nombre ?? "").replace(/\p{Cc}/gu, "").trim();
  // Por caracteres y no por unidades UTF-16: así cuenta `display_name varchar(60)`.
  if ([...limpio].length > NOMBRE_MAX_CARACTERES) return null;
  const comun = { trabajoUuid: normalizarUuid(trabajoUuid), nombre: limpio === "" ? null : limpio };
  if (accion === "marcar" || accion === "desmarcar") {
    return typeof corteId === "string" ? { ...comun, accion, corteId } : null;
  }
  if (accion === "deshacer" || accion === "reiniciar") {
    return typeof base === "number" && Number.isSafeInteger(base) && base >= 0 ? { ...comun, accion, base } : null;
  }
  return null;
}

/** POST /api/erp/proyectos/{uuid}/cortes/{placaId}/eventos. Solo Origin propio. Quién cortó sale de la sesión. */
export async function postEvento(request: Request, deps: DepsCortes, proyectoUuid: string, placaId: string): Promise<Response> {
  if (!mismoOrigen(request)) return respuestaJson({ error: "origen" }, 403);
  const t = await trabajoConModelo(request, deps, proyectoUuid);
  if (!t.ok) return t.respuesta;
  const { tenantId, job } = t;
  const session = await leerSesion(deps, cookieDeSesion(request.headers.get("cookie")));
  if (!session) return respuestaJson({ error: "no-autenticada" }, 401);

  const pedido = leerPedido(await cuerpoJson(request, CUERPO_MAX_EVENTO_BYTES));
  if (!pedido) return respuestaJson({ error: "pedido-invalido" }, 400);
  // Antes que la placa: un envío nuevo puede traer el mismo .svg y el placaId sería igual.
  if (pedido.trabajoUuid !== normalizarUuid(job.id)) return respuestaJson({ error: "envio-nuevo" }, 404);
  const p = await placaPedida(deps, tenantId, job.id, placaId);
  if (!p.ok) return p.respuesta;

  const { cutEvents } = deps.persistence;
  const listar = () => cutEvents.list(tenantId, job.id, p.ref);
  const estado = (eventos: readonly EventoCorte[]) => estadoDe(job.id, placaId, eventos);
  const quien = { erpUsuario: session.erpUserId, nombre: pedido.nombre };
  /** Agrega sobre `eventos` y devuelve el estado nuevo, o null si otro escribió en el medio. */
  const agregar = async (eventos: EventoCorte[], tipo: EventoCorte["tipo"], corteId: string | null) => {
    try {
      const ultimo = eventos.at(-1)?.seq ?? 0;
      const nuevo = await cutEvents.append(tenantId, job.id, p.ref, ultimo, { tipo, corteId, ...quien });
      return respuestaJson(estado([...eventos, nuevo]));
    } catch (error) {
      if (error instanceof SecuenciaDeCortesDesactualizadaError) return null;
      throw error;
    }
  };

  if ("corteId" in pedido) {
    const { corteId } = pedido;
    if (!p.lectura.ok || !p.lectura.cortes?.some((c) => c.corteId === corteId)) return respuestaJson({ error: "pedido-invalido" }, 400);
    const hecho = pedido.accion === "marcar";
    for (let intento = 0; intento < INTENTOS_DE_MARCA; intento++) {
      const eventos = await listar();
      if (Object.hasOwn(plegarEventos(eventos).hechos, corteId) === hecho) return respuestaJson(estado(eventos));
      const respuesta = await agregar(eventos, hecho ? "hecho" : "deshecho", corteId);
      if (respuesta) return respuesta;
    }
    return respuestaJson({ error: "ocupado" }, 503);
  }

  // `deshacer` y `reiniciar` actúan solo sobre lo que la pantalla vio (`base`): un único intento.
  const conflicto = (error: string, eventos: readonly EventoCorte[]) => respuestaJson({ error, estado: estado(eventos) }, 409);
  const eventos = await listar();
  const { seq, hechos } = plegarEventos(eventos);
  if (pedido.base !== seq) return conflicto("desactualizado", eventos);
  let corteId: string | null = null;
  if (pedido.accion === "deshacer") {
    corteId = objetivoDeshacer(eventos);
    if (corteId === null) return conflicto("nada-que-deshacer", eventos);
  } else if (Object.keys(hechos).length === 0) {
    return respuestaJson(estado(eventos));
  }
  const respuesta = await agregar(eventos, pedido.accion === "deshacer" ? "deshecho" : "reinicio", corteId);
  return respuesta ?? conflicto("desactualizado", await listar());
}
