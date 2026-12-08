// R4 (docs/spec-r4-seccion-de-cortes.md §6.4): sección de cortes. El trabajo suma el estado del diagrama de placas
// (SVG de OpenCutList) y la tabla cut_event guarda los checks como eventos que solo se agregan (regla 5 del modelo de
// datos, A-15). Mismas reglas que 0001 y 0002 (B2: tenant_id en toda tabla y en toda clave foránea).
// Una migración aplicada no se edita: se agrega otra.
// Nunca se guarda la URL de `svgPlacas` ni su query (IE-15).

import { MssqlAdapter, PostgresAdapter, sql, type Kysely } from "kysely";

/** Tipo de fecha según el motor. SQL Server, sin probar (ADR-002). */
function fechaDe(db: Kysely<unknown>): "timestamptz" | "datetime" {
  const adapter = db.getExecutor().adapter;
  if (adapter instanceof PostgresAdapter) return "timestamptz";
  if (adapter instanceof MssqlAdapter) return "datetime";
  throw new Error("Motor de base no previsto en la migración 0003.");
}

const ID = "varchar(64)";
const HASH = "varchar(80)";
const CORTO = "varchar(40)";
const NOMBRE = "varchar(200)";
const LARGO = "varchar(2000)";

export async function up(db: Kysely<unknown>): Promise<void> {
  const fecha = fechaDe(db);
  const s = db.schema;

  // §6.4: estado del SVG del envío, todo nulable. NULL en svg_status = trabajo anterior a 0003: se lee como `ausente`.
  // svg_status: ausente | guardado | error. svg_sha256: el de los bytes descargados (zip o SVG suelto).
  // svg_message: acotado como el mensaje del trabajo (IC-I7).
  // Un alterTable con varios addColumn genera SQL de PostgreSQL; en SQL Server, sin probar (ADR-002).
  await s
    .alterTable("job")
    .addColumn("svg_status", CORTO)
    .addColumn("svg_sha256", HASH)
    .addColumn("svg_name", NOMBRE)
    .addColumn("svg_version", "integer")
    .addColumn("svg_message", LARGO)
    .execute();
  // Revisión U-esquema-cortes: solo los tres estados (o NULL), y `guardado` siempre con sha256 y nombre.
  await s
    .alterTable("job")
    .addCheckConstraint("job_svg_status_ck", sql`svg_status is null or svg_status in ('ausente', 'guardado', 'error')`)
    .execute();
  await s
    .alterTable("job")
    .addCheckConstraint(
      "job_svg_guardado_ck",
      sql`svg_status is null or svg_status <> 'guardado' or (svg_sha256 is not null and svg_name is not null)`,
    )
    .execute();

  // §6.4 y D-R4-4: un evento por check. La placa es (sheet_sha256, sheet_position): dos .svg idénticos en el mismo
  // envío son dos placas, cada una con su secuencia. `seq` empieza en 1 por (trabajo, placa) y no tiene huecos; el
  // único cut_event_seq_uq es lo que hace atómico el `append` (A-16). cut_id es NULL solo en `reinicio` (el CHECK no
  // compara booleanos, así vale también en SQL Server). La FK a job va sin `on delete`: un trabajo con eventos no se
  // borra (revisión U-esquema-cortes; `abandon` lanza TrabajoConEventosDeCorteError, ASUMIDO).
  await s
    .createTable("cut_event")
    .addColumn("tenant_id", ID, (c) => c.notNull())
    .addColumn("id", ID, (c) => c.notNull())
    .addColumn("job_id", ID, (c) => c.notNull())
    .addColumn("sheet_sha256", HASH, (c) => c.notNull())
    .addColumn("sheet_position", "integer", (c) => c.notNull())
    .addColumn("seq", "integer", (c) => c.notNull())
    .addColumn("kind", CORTO, (c) => c.notNull())
    .addColumn("cut_id", HASH)
    .addColumn("erp_user_id", NOMBRE, (c) => c.notNull())
    .addColumn("display_name", "varchar(60)")
    .addColumn("occurred_at", fecha, (c) => c.notNull())
    .addPrimaryKeyConstraint("cut_event_pk", ["tenant_id", "id"])
    .addForeignKeyConstraint("cut_event_tenant_fk", ["tenant_id"], "tenant", ["id"])
    .addForeignKeyConstraint("cut_event_job_fk", ["tenant_id", "job_id"], "job", ["tenant_id", "id"])
    .addUniqueConstraint("cut_event_seq_uq", ["tenant_id", "job_id", "sheet_sha256", "sheet_position", "seq"])
    .addCheckConstraint("cut_event_kind_ck", sql`kind in ('hecho', 'deshecho', 'reinicio')`)
    .addCheckConstraint("cut_event_cut_id_ck", sql`(kind = 'reinicio' and cut_id is null) or (kind <> 'reinicio' and cut_id is not null)`)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const s = db.schema;
  await s.dropTable("cut_event").execute();
  await s.alterTable("job").dropConstraint("job_svg_guardado_ck").execute();
  await s.alterTable("job").dropConstraint("job_svg_status_ck").execute();
  await s
    .alterTable("job")
    .dropColumn("svg_message")
    .dropColumn("svg_version")
    .dropColumn("svg_name")
    .dropColumn("svg_sha256")
    .dropColumn("svg_status")
    .execute();
}
