// S2: lista de migraciones, en orden por nombre. Se importan a mano (no se leen de la carpeta) para que corran igual
// en los scripts, en las pruebas y en un build. Una migración aplicada no se edita: se agrega otra.

import type { Migration } from "kysely";
import * as inicial from "./0001_inicial";
import * as integracionErp from "./0002_integracion_erp";
import * as cortes from "./0003_cortes";

export const migrations: Record<string, Migration> = {
  "0001_inicial": inicial,
  "0002_integracion_erp": integracionErp,
  "0003_cortes": cortes,
};

/** Tablas que crea S2 (docs/modelo-de-datos.md §2, columna «Sesión»). */
export const S2_TABLES = [
  "tenant",
  "project",
  "furniture",
  "design_version",
  "module",
  "piece_type",
  "qr_code",
  "stored_file",
  "listing",
  "engine_run",
] as const;

/** Tablas que agrega la integración con el ERP (0002_integracion_erp, spec v0.3: IE-2, IE-9, IE-10). */
export const IE_TABLES = ["session", "file_content", "job"] as const;

/** Tablas que agrega la sección de cortes (0003_cortes, docs/spec-r4-seccion-de-cortes.md §6.4). */
export const CUT_TABLES = ["cut_event"] as const;

/** Todas las tablas después de la última migración. */
export const ALL_TABLES = [...S2_TABLES, ...IE_TABLES, ...CUT_TABLES] as const;
