// S3-I1 (docs/spec-s3-almacenamiento-archivos.md v0.2): el almacén de la integración con el ERP (`Almacen`: el zip y
// el CSV de cada envío, por sha256) sobre `FileStore` + `stored_file`, en lugar de la tabla `file_content`. Solo
// servidor. Lo elige `FILE_STORE` (src/server/archivos.ts); sin esa variable, todo sigue en la base, como antes.

import { assertSha256 } from "./keys";
import { readFileBySha256, saveFile, type FileDeps } from "./usecases";

/** Qué archivo del envío es: el modelo (zip), el listado (CSV) o el diagrama de placas (zip o SVG suelto, R4 §6.4). */
export type ClaseDelEnvio = "modelo" | "csv" | "svg";

/** La misma forma que `Almacen` de src/persistence/ports.ts (src/files no la importa: PB-13). */
export interface AlmacenDeArchivos {
  guardar(tenantId: string, sha256: string, datos: Uint8Array, clase?: ClaseDelEnvio): Promise<void>;
  leer(tenantId: string, sha256: string): Promise<Uint8Array | null>;
}

/**
 * S3-I7: los topes de la integración (ERP_ZIP_MAX_BYTES, ERP_CSV_MAX_BYTES y, R4 §6.4, ERP_SVG_MAX_BYTES), para no
 * rechazar acá lo que ya se aceptó. `svgMaxBytes` vale para las dos formas del diagrama de placas (zip o SVG suelto).
 */
export interface LimitesAlmacen {
  zipMaxBytes?: number;
  csvMaxBytes?: number;
  svgMaxBytes?: number;
}

const empiezaConPK = (datos: Uint8Array) => datos[0] === 0x50 && datos[1] === 0x4b;

/**
 * Clase del archivo del envío (S3-I8, revisión del 21/11): la dice quien guarda (postTrabajo sabe cuál es el modelo,
 * cuál el CSV y cuál el diagrama de placas). `svg` (R4 §6.4): zip si empieza con «PK»; si no, un SVG suelto. Sin
 * clase, por la firma: zip si empieza con «PK»; si no, CSV (como antes). El tope sale de la clase del envío, no de la
 * del archivo: un zip de placas usa `svgMaxBytes`, no `zipMaxBytes`.
 */
function claseDe(datos: Uint8Array, clase: ClaseDelEnvio | undefined, limites: LimitesAlmacen) {
  const zip = (nombre: string, maxBytes: number | undefined) => ({ kind: "zip", contentType: "application/zip", nombre, maxBytes }) as const;
  const csv = { kind: "csv", contentType: "text/csv", nombre: "piezas.csv", maxBytes: limites.csvMaxBytes } as const;
  switch (clase) {
    case "modelo":
      return zip("modelo.zip", limites.zipMaxBytes);
    case "csv":
      return csv;
    case "svg":
      return empiezaConPK(datos)
        ? zip("placas.zip", limites.svgMaxBytes)
        : ({ kind: "svg", contentType: "image/svg+xml", nombre: "placas.svg", maxBytes: limites.svgMaxBytes } as const);
    case undefined:
      return empiezaConPK(datos) ? zip("modelo.zip", limites.zipMaxBytes) : csv;
  }
}

export function createFileAlmacen(deps: FileDeps, limites: LimitesAlmacen = {}): AlmacenDeArchivos {
  return {
    async guardar(tenantId, sha256, datos, clase) {
      assertSha256(sha256);
      const c = claseDe(datos, clase, limites);
      await saveFile(deps, tenantId, { kind: c.kind, contentType: c.contentType, originalName: c.nombre, body: datos, uploadedBy: "erp", expectedSha256: sha256, maxBytes: c.maxBytes });
    },
    async leer(tenantId, sha256) {
      assertSha256(sha256);
      const leido = await readFileBySha256(deps, tenantId, sha256);
      return leido ? leido.body : null;
    },
  };
}
