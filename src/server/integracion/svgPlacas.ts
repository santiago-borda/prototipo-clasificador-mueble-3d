// R4-D (docs/spec-r4-seccion-de-cortes.md §6.1, A-01 a A-09, D-R4-4; enmienda de IE-I19 a IE-I22 del §7): el
// diagrama de placas (`svgPlacas`) que manda el ERP en POST /api/trabajos. Solo servidor (node:crypto, node:zlib).
//
//   abrirSvgPlacas  zip o SVG suelto → lista ordenada de .svg con su placaId. No parsea el SVG (eso es leerPlaca, al
//                   leer la sección de cortes). R4-E la reusa para servir las placas.
//   recibirSvgPlacas  valida la URL, descarga, verifica el sha256, abre y guarda en el almacén con la clase `svg`.
//                   Devuelve el `JobSvg` para `jobs.setSvg`. **Nunca hace fallar el envío** (A-07): todo problema es un
//                   `error` cuyo mensaje termina con «Volvé a enviar el proyecto desde el ERP.»; una red caída o un 5xx
//                   tampoco dan 503. La URL y su query no van al mensaje ni al registro (IE-15).

import { placaIdDe } from "@/lib/cortes/placa";
import type { JobSvg } from "@/persistence/ports";
import { DescargaFallida } from "@/server/erp/errores";
import { descargar, motivoUrlRechazada, sha256Hex, type MotivoUrlRechazada } from "@/server/erp/descarga";
import { leerZip, ZipInvalidoError, type MotivoZipInvalido } from "@/server/erp/zip";
import type { SvgPlacasDelEnvio } from "./envio";
import type { DepsIntegracion } from "./sesion";

/** A-09: hasta 50 placas por envío (las posiciones que acepta `leerPlacaId`). */
export const MAX_PLACAS_POR_ENVIO = 50;

export interface PlacaDelEnvio {
  /** Ruta dentro del zip, o el nombre del archivo si vino suelto. */
  nombre: string;
  /** 1-based, en orden binario de nombres (D-R4-4); 1 si vino suelto. */
  posicion: number;
  /** sha256 de los bytes del .svg (no del zip), hexadecimal en minúsculas. */
  sha256: string;
  /** `<sha256>-<posición>` (`placaIdDe`). */
  placaId: string;
  datos: Uint8Array;
}

export type MotivoSvgPlacasInvalido = Exclude<MotivoZipInvalido, "sin-dae"> | "sin-svg" | "demasiadas-placas" | "no-es-svg";

export type AperturaSvgPlacas =
  | { ok: true; forma: "zip" | "svg"; placas: PlacaDelEnvio[] }
  | { ok: false; motivo: MotivoSvgPlacasInvalido };

const empiezaConPK = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
const ascii = (b: Uint8Array, desde: number, s: string) => [...s].every((c, i) => b[desde + i] === c.charCodeAt(0));

/** A-02: un SVG suelto empieza con `<?xml` o `<svg` (tras un BOM opcional) y, como texto, no trae bytes nulos. */
function esSvgSuelto(b: Uint8Array): boolean {
  const desde = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  return (ascii(b, desde, "<?xml") || ascii(b, desde, "<svg")) && !b.includes(0);
}

const porNombre = (a: { nombre: string }, b: { nombre: string }) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0);

/**
 * Zip («PK»): las entradas `.svg` (sin distinguir mayúsculas), en orden binario de la ruta; con el mismo nombre, en
 * su orden dentro del zip (A-26: `sort` es estable). `maxBytes` es tope del archivo y de todo lo que descomprime (V4).
 * Si no, un SVG suelto (posición 1, con `nombre`).
 */
export function abrirSvgPlacas(bytes: Uint8Array, opciones: { maxBytes: number; nombre: string }): AperturaSvgPlacas {
  if (bytes.length > opciones.maxBytes) return { ok: false, motivo: "demasiado-grande" };
  const placa = (nombre: string, datos: Uint8Array, posicion: number): PlacaDelEnvio => {
    const sha256 = sha256Hex(datos);
    return { nombre, posicion, sha256, placaId: placaIdDe({ sha256, posicion }), datos };
  };
  if (!empiezaConPK(bytes)) return esSvgSuelto(bytes) ? { ok: true, forma: "svg", placas: [placa(opciones.nombre, bytes, 1)] } : { ok: false, motivo: "no-es-svg" };
  let entradas;
  try {
    entradas = leerZip(bytes, { maxBytes: opciones.maxBytes });
  } catch (e) {
    if (!(e instanceof ZipInvalidoError)) throw e;
    return { ok: false, motivo: e.motivo === "sin-dae" ? "formato" : e.motivo };
  }
  const svgs = entradas.filter((e) => /\.svg$/i.test(e.nombre)).sort(porNombre);
  if (svgs.length === 0) return { ok: false, motivo: "sin-svg" };
  if (svgs.length > MAX_PLACAS_POR_ENVIO) return { ok: false, motivo: "demasiadas-placas" };
  return { ok: true, forma: "zip", placas: svgs.map((e, i) => placa(e.nombre, e.datos, i + 1)) };
}

/** A-07: todo mensaje de error del SVG termina así (repetir el mismo envioUuid de un `success` no lo cambia). */
export const FIN_MENSAJE_SVG = "Volvé a enviar el proyecto desde el ERP.";

const TEXTO_URL: Record<MotivoUrlRechazada, string> = {
  "no-es-url": "no es una URL",
  "no-es-https": "tiene que ser https",
  "con-credenciales": "no puede llevar usuario ni clave",
  "sin-origenes-configurados": "este sistema todavía no tiene configurado el origen de las URLs firmadas",
  "origen-no-permitido": "no es de un origen permitido",
};

const TEXTO_APERTURA: Record<MotivoSvgPlacasInvalido, string> = {
  "demasiado-grande": "el zip descomprimido es más grande que el máximo permitido",
  formato: "no es un zip válido o está dañado",
  "ruta-insegura": "el zip tiene rutas no permitidas (por ejemplo con «..»)",
  "metodo-no-soportado": "el zip usa una compresión no soportada",
  cifrado: "el zip está cifrado",
  "demasiadas-entradas": "el zip tiene demasiados archivos",
  "sin-svg": "el zip no trae ningún .svg",
  "demasiadas-placas": `el zip trae más de ${MAX_PLACAS_POR_ENVIO} placas`,
  "no-es-svg": "el archivo no es un zip ni un SVG",
};

/** Resultado de la recepción: el estado para `jobs.setSvg` y un motivo corto para el registro (sin URL ni nombre). */
export interface RecepcionSvg {
  svg: JobSvg;
  motivo: string;
}

const conFin = (texto: string) => `${texto} ${FIN_MENSAJE_SVG}`;

function textoDescarga(e: DescargaFallida): string {
  if (e.detalle === "demasiado-grande") return "El diagrama de placas (SVG) es más grande que el máximo permitido.";
  if (e.detalle.startsWith("http-")) return `No se pudo descargar el diagrama de placas (SVG): la URL respondió ${e.detalle.replace("http-", "HTTP ")}.`;
  return "No se pudo descargar el diagrama de placas (SVG): no respondió a tiempo o la red falló.";
}

/**
 * §6.1: después de verificar modelo y CSV y antes de `settle`. Con `ausente` no hace nada más que devolverlo. Guarda
 * en el almacén solo si todo salió bien (clase `svg`; el tope es `config.svgMaxBytes`, el mismo del almacén).
 */
export async function recibirSvgPlacas(deps: DepsIntegracion, tenantId: string, svgPlacas: SvgPlacasDelEnvio): Promise<RecepcionSvg> {
  if (svgPlacas.tipo === "ausente") return { svg: { estado: "ausente" }, motivo: "ausente" };
  if (svgPlacas.tipo === "invalido") {
    return {
      svg: { estado: "error", mensaje: conFin("El diagrama de placas (SVG) llegó en una forma no reconocida (forma-no-reconocida): se espera una URL o un objeto con url, nombre, version y sha256."), sha256: null, nombre: null, version: null },
      motivo: "forma-no-reconocida",
    };
  }
  const { config } = deps;
  const error = (texto: string, motivo: string): RecepcionSvg => ({
    svg: { estado: "error", mensaje: conFin(texto), sha256: null, nombre: svgPlacas.nombre, version: svgPlacas.version },
    motivo,
  });

  // A-08: no se descarga (evita SSRF); el envío sigue.
  const rechazo = motivoUrlRechazada(svgPlacas.url, config.blobOrigenes, { permitirHttp: config.modo === "simulado" });
  if (rechazo) return error(`El diagrama de placas (SVG) no se descargó: la URL ${TEXTO_URL[rechazo]} (url-rechazada).`, `url-${rechazo}`);

  let bytes: Uint8Array;
  try {
    bytes = await descargar(svgPlacas.url, { archivo: "svg", maxBytes: config.svgMaxBytes, timeoutMs: config.timeoutMs, fetchImpl: deps.fetchImpl });
  } catch (e) {
    if (!(e instanceof DescargaFallida)) throw e;
    return error(textoDescarga(e), `descarga-${e.detalle}`);
  }

  // A-06: con sha256, se verifica; sin él, se calcula y se avisa.
  const sha256 = sha256Hex(bytes);
  if (svgPlacas.sha256 !== null && svgPlacas.sha256 !== sha256) {
    return error("El diagrama de placas (SVG) descargado no coincide con su sha256: el archivo cambió o se dañó.", "sha256");
  }
  const apertura = abrirSvgPlacas(bytes, { maxBytes: config.svgMaxBytes, nombre: svgPlacas.nombre });
  if (!apertura.ok) return error(`El diagrama de placas (SVG) no se pudo usar: ${TEXTO_APERTURA[apertura.motivo]}.`, apertura.motivo);

  await deps.persistence.almacen.guardar(tenantId, sha256, bytes, "svg");
  return {
    svg: {
      estado: "guardado",
      sha256,
      nombre: svgPlacas.nombre,
      version: svgPlacas.version,
      mensaje: svgPlacas.sha256 === null ? "Integridad sin verificar: el envío no trajo el sha256 del diagrama de placas." : null,
    },
    motivo: "guardado",
  };
}
