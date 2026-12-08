// S2: PB-1 (B1, migraciones idempotentes) y PB-2 (B2, tenant_id en toda tabla y en toda clave foránea).
// Contra PostgreSQL; sin TEST_DATABASE_URL se saltea y lo dice.
// R4 (docs/spec-r4-seccion-de-cortes.md §6.4): R4-30 y TR4-35 sobre 0003_cortes. Lo que no necesita base (la lista de
// migraciones y el DDL que compila Kysely para PostgreSQL) corre siempre; lo demás, solo con TEST_DATABASE_URL.

import {
  DummyDriver,
  Kysely as KyselyDb,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  sql,
  type Kysely,
} from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateToLatest } from "../../db/migrate";
import { down } from "../../db/migrations/0001_inicial";
import { down as down0002 } from "../../db/migrations/0002_integracion_erp";
import { down as down0003, up as up0003 } from "../../db/migrations/0003_cortes";
import { ALL_TABLES, CUT_TABLES, migrations } from "../../db/migrations";
import { TrabajoConEventosDeCorteError } from "@/persistence/ports";
import { createSqlPersistence } from "@/persistence/sql";
import { AVISO_SIN_BASE, conDdlSerializado, createTestSchema, TEST_DATABASE_URL, type TestSchema } from "./postgres";

describe.skipIf(TEST_DATABASE_URL)("migraciones sin base", () => {
  it.skip(AVISO_SIN_BASE, () => {});
});

/** El SQL que una migración manda a PostgreSQL, sin base: Kysely con el compilador de PostgreSQL y un driver mudo. */
async function ddlDe(fn: (db: Kysely<unknown>) => Promise<void>): Promise<string[]> {
  const sentencias: string[] = [];
  const db = new KyselyDb<unknown>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    log: (evento) => {
      if (evento.level === "query") sentencias.push(evento.query.sql);
    },
  });
  try {
    await fn(db);
  } finally {
    await db.destroy();
  }
  return sentencias;
}

describe("R4-30: 0003_cortes, lista de migraciones y DDL compilado para PostgreSQL (sin base)", () => {
  it("la lista suma 0003_cortes al final; CUT_TABLES es cut_event y ALL_TABLES la incluye", () => {
    expect(Object.keys(migrations)).toEqual(["0001_inicial", "0002_integracion_erp", "0003_cortes"]);
    expect([...CUT_TABLES]).toEqual(["cut_event"]);
    expect(ALL_TABLES.filter((t) => t === "cut_event")).toEqual(["cut_event"]);
    expect(ALL_TABLES.at(-1)).toBe("cut_event");
  });

  it("up: job suma svg_status, svg_sha256, svg_name, svg_version y svg_message, todas nulables y sin URL", async () => {
    const ddl = await ddlDe(up0003);
    const job = ddl.filter((s) => s.startsWith('alter table "job"') && s.includes("add column"));
    const columnas = job.join("\n");
    for (const c of [
      '"svg_status" varchar(40)',
      '"svg_sha256" varchar(80)',
      '"svg_name" varchar(200)',
      '"svg_version" integer',
      '"svg_message" varchar(2000)',
    ]) {
      expect(columnas).toContain(`add column ${c}`);
    }
    expect(columnas).not.toMatch(/not null/i);
    expect(ddl.join("\n")).not.toMatch(/url/i);
  });

  it("up (revisión U-esquema-cortes): job suma el CHECK de svg_status y el de guardado con sha256 y nombre", async () => {
    const job = (await ddlDe(up0003)).filter((s) => s.startsWith('alter table "job"')).join("\n");
    expect(job).toContain("add constraint \"job_svg_status_ck\" check (svg_status is null or svg_status in ('ausente', 'guardado', 'error'))");
    expect(job).toContain(
      "add constraint \"job_svg_guardado_ck\" check (svg_status is null or svg_status <> 'guardado' or (svg_sha256 is not null and svg_name is not null))",
    );
  });

  it("up: cut_event con sus columnas, PK, FK con tenant_id, cut_event_seq_uq y los dos CHECK", async () => {
    const ddl = await ddlDe(up0003);
    const crear = ddl.filter((s) => s.startsWith('create table "cut_event"'));
    expect(crear).toHaveLength(1);
    const t = crear[0];
    for (const c of [
      '"tenant_id" varchar(64) not null',
      '"id" varchar(64) not null',
      '"job_id" varchar(64) not null',
      '"sheet_sha256" varchar(80) not null',
      '"sheet_position" integer not null',
      '"seq" integer not null',
      '"kind" varchar(40) not null',
      '"cut_id" varchar(80),',
      '"erp_user_id" varchar(200) not null',
      '"display_name" varchar(60),',
      '"occurred_at" timestamptz not null',
      'constraint "cut_event_pk" primary key ("tenant_id", "id")',
      'constraint "cut_event_tenant_fk" foreign key ("tenant_id") references "tenant" ("id")',
      'constraint "cut_event_job_fk" foreign key ("tenant_id", "job_id") references "job" ("tenant_id", "id")',
      'constraint "cut_event_seq_uq" unique ("tenant_id", "job_id", "sheet_sha256", "sheet_position", "seq")',
      "constraint \"cut_event_kind_ck\" check (kind in ('hecho', 'deshecho', 'reinicio'))",
      // Revisión U-esquema-cortes: sin comparar booleanos, así vale también en SQL Server.
      "constraint \"cut_event_cut_id_ck\" check ((kind = 'reinicio' and cut_id is null) or (kind <> 'reinicio' and cut_id is not null))",
    ]) {
      expect(t).toContain(c);
    }
    // Once columnas, ni una más.
    expect(t.match(/"[a-z_0-9]+" (varchar|integer|timestamptz)/g)).toHaveLength(11);
    // Revisión U-esquema-cortes: la FK a job sin `on delete` (abandon no borra un trabajo con eventos de corte).
    expect(t).not.toMatch(/on delete/i);
  });

  it("down: borra cut_event, después los dos CHECK de job y al final las cinco columnas svg_*", async () => {
    const ddl = await ddlDe(down0003);
    expect(ddl[0]).toBe('drop table "cut_event"');
    expect(ddl[1]).toBe('alter table "job" drop constraint "job_svg_guardado_ck"');
    expect(ddl[2]).toBe('alter table "job" drop constraint "job_svg_status_ck"');
    const resto = ddl.slice(3).join("\n");
    for (const c of ["svg_status", "svg_sha256", "svg_name", "svg_version", "svg_message"]) {
      expect(resto).toContain(`drop column "${c}"`);
    }
    expect(ddl.slice(1).every((s) => s.startsWith('alter table "job"'))).toBe(true);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("migraciones (PostgreSQL)", () => {
  let t: TestSchema;
  let aplicadas: string[];

  beforeAll(async () => {
    t = await createTestSchema({ migrate: false });
    aplicadas = await conDdlSerializado(() => migrateToLatest(t.db as Kysely<unknown>, { schema: t.schema }));
  });
  afterAll(async () => {
    await t?.drop();
  });

  const tablas = async (): Promise<string[]> => {
    const { rows } = await sql<{ table_name: string }>`
      select table_name from information_schema.tables where table_schema = ${t.schema} order by table_name`.execute(t.db);
    return rows.map((r) => r.table_name).filter((name) => !name.startsWith("kysely_"));
  };

  // Enmendada por la integración con el ERP (0002_integracion_erp, spec v0.3): diez tablas de S2 más session,
  // file_content y job. Enmendada por R4 (R4-30): más cut_event (0003_cortes).
  it("PB-1 (B1): una base vacía queda con todas las tablas, y migrar de nuevo no aplica nada", async () => {
    expect(aplicadas).toEqual(["0001_inicial", "0002_integracion_erp", "0003_cortes"]);
    expect(await tablas()).toEqual([...ALL_TABLES].sort());
    expect(await conDdlSerializado(() => migrateToLatest(t.db as Kysely<unknown>, { schema: t.schema }))).toEqual([]);
    expect(await tablas()).toEqual([...ALL_TABLES].sort());
  });

  it("IE-9: únicos project_erp_uq (tenant_id, erp_project_id) y job_envio_uq (tenant_id, envio_uuid)", async () => {
    const { rows } = await sql<{ conname: string }>`
      select c.conname from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'u' and n.nspname = ${t.schema} and c.conname in ('project_erp_uq', 'job_envio_uq') order by 1`.execute(t.db);
    expect(rows.map((r) => r.conname)).toEqual(["job_envio_uq", "project_erp_uq"]);
  });

  it("IE-2 / TIE-7: la tabla session no tiene ninguna columna para el token del ERP", async () => {
    const { rows } = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_schema = ${t.schema} and table_name = 'session' order by column_name`.execute(t.db);
    expect(rows.map((r) => r.column_name)).toEqual(["created_at", "erp_tenant_id", "erp_user_id", "expires_at", "id", "revoked_at", "tenant_id"]);
  });

  it("PB-2 (B2): toda tabla salvo tenant tiene tenant_id NOT NULL", async () => {
    const { rows } = await sql<{ table_name: string; is_nullable: string }>`
      select table_name, is_nullable from information_schema.columns
      where table_schema = ${t.schema} and column_name = 'tenant_id' order by table_name`.execute(t.db);
    expect(rows.map((r) => r.table_name)).toEqual(ALL_TABLES.filter((name) => name !== "tenant").sort());
    expect(rows.filter((r) => r.is_nullable !== "NO")).toEqual([]);
  });

  it("PB-2 (B2): toda clave foránea incluye tenant_id, y las que no van a tenant apuntan a (tenant_id, ...)", async () => {
    const { rows } = await sql<{ tabla: string; nombre: string; columnas: string[]; destino: string; columnas_destino: string[] }>`
      select c.conrelid::regclass::text as tabla, c.conname as nombre, c.confrelid::regclass::text as destino,
        array(select a.attname::text from unnest(c.conkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum order by k.ord) as columnas,
        array(select a.attname::text from unnest(c.confkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum order by k.ord) as columnas_destino
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = ${t.schema} order by 1, 2`.execute(t.db);

    expect(rows.length).toBeGreaterThanOrEqual(ALL_TABLES.length - 1);
    for (const fk of rows) {
      expect(fk.columnas[0], fk.nombre).toBe("tenant_id");
      if (fk.destino === "tenant") expect(fk.columnas_destino, fk.nombre).toEqual(["id"]);
      else expect(fk.columnas_destino[0], fk.nombre).toBe("tenant_id");
    }
    // Cada tabla con tenant_id lo ata a `tenant`.
    const aTenant = rows.filter((fk) => fk.destino === "tenant").map((fk) => fk.tabla).sort();
    expect(aTenant).toEqual(ALL_TABLES.filter((name) => name !== "tenant").sort());
  });

  it("R4-30: job suma las cinco columnas svg_*, todas nulables (NULL = trabajo anterior a 0003)", async () => {
    const { rows } = await sql<{ column_name: string; data_type: string; largo: number | null; is_nullable: string }>`
      select column_name, data_type, character_maximum_length as largo, is_nullable from information_schema.columns
      where table_schema = ${t.schema} and table_name = 'job' and column_name like 'svg\\_%' order by column_name`.execute(t.db);
    expect(rows).toEqual([
      { column_name: "svg_message", data_type: "character varying", largo: 2000, is_nullable: "YES" },
      { column_name: "svg_name", data_type: "character varying", largo: 200, is_nullable: "YES" },
      { column_name: "svg_sha256", data_type: "character varying", largo: 80, is_nullable: "YES" },
      { column_name: "svg_status", data_type: "character varying", largo: 40, is_nullable: "YES" },
      { column_name: "svg_version", data_type: "integer", largo: null, is_nullable: "YES" },
    ]);
  });

  it("R4-30: cut_event tiene el único cut_event_seq_uq (tenant_id, job_id, sheet_sha256, sheet_position, seq) y los CHECK de kind y cut_id", async () => {
    const { rows } = await sql<{ conname: string; contype: string; columnas: string[] }>`
      select c.conname, c.contype::text as contype,
        array(select a.attname::text from unnest(c.conkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum order by k.ord) as columnas
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where n.nspname = ${t.schema} and c.conrelid::regclass::text = 'cut_event' and c.contype in ('u', 'c') order by 1`.execute(t.db);
    expect(rows.map((r) => [r.conname, r.contype])).toEqual([
      ["cut_event_cut_id_ck", "c"],
      ["cut_event_kind_ck", "c"],
      ["cut_event_seq_uq", "u"],
    ]);
    expect(rows.find((r) => r.conname === "cut_event_seq_uq")?.columnas).toEqual(["tenant_id", "job_id", "sheet_sha256", "sheet_position", "seq"]);
  });

  describe("TR4-35 (R4-35): la base rechaza eventos de corte mal formados", () => {
    let tenantId: string;
    let jobId: string;
    let n = 0;

    beforeAll(async () => {
      const p = createSqlPersistence(t.db);
      const tenant = await p.tenants.ensureErpTenant({ erpTenantId: "5e1a0000-0000-4000-8000-0000000c0035", name: "TR4-35" });
      const projectId = await p.projects.upsertErpProject(tenant.id, { erpProjectId: "5e1a0000-0000-4000-8000-000000000035", code: "P-35", name: "TR4-35", deliveryDate: null });
      const { job } = await p.jobs.create(tenant.id, {
        envioUuid: "7f6d0000-0000-4000-8000-000000000035",
        projectId,
        status: "success",
        message: "ok",
        model: { sha256: "a".repeat(64), version: 1, name: "m.zip" },
        csv: { sha256: "b".repeat(64), version: 1, name: "p.csv" },
      });
      tenantId = tenant.id;
      jobId = job.id;
    });

    /** Inserta una fila en cut_event; una clave con `undefined` no se manda (la columna queda sin valor). */
    const insertar = (cambios: Record<string, unknown> = {}) => {
      n += 1;
      const fila: Record<string, unknown> = {
        tenant_id: tenantId,
        id: `tr4-35-${n}`,
        job_id: jobId,
        sheet_sha256: "c".repeat(64),
        sheet_position: 1,
        seq: n,
        kind: "hecho",
        cut_id: "v:982.0:0.0-1200.0",
        erp_user_id: "u-1",
        display_name: null,
        occurred_at: new Date("2026-12-07T12:00:00.000Z"),
        ...cambios,
      };
      const claves = Object.keys(fila).filter((k) => fila[k] !== undefined);
      return sql`insert into cut_event (${sql.join(claves.map((k) => sql.ref(k)))}) values (${sql.join(claves.map((k) => fila[k]))})`.execute(t.db);
    };

    it("un hecho y un reinicio bien formados entran", async () => {
      await expect(insertar()).resolves.toBeDefined();
      await expect(insertar({ kind: "reinicio", cut_id: null })).resolves.toBeDefined();
      await expect(insertar({ kind: "deshecho" })).resolves.toBeDefined();
    });

    it("kind fuera de hecho, deshecho y reinicio falla por cut_event_kind_ck", async () => {
      await expect(insertar({ kind: "marcado" })).rejects.toMatchObject({ constraint: "cut_event_kind_ck" });
    });

    it("sin sheet_position falla por no nulo", async () => {
      await expect(insertar({ sheet_position: undefined })).rejects.toMatchObject({ code: "23502", column: "sheet_position" });
    });

    it("un hecho sin cut_id y un reinicio con cut_id fallan por cut_event_cut_id_ck", async () => {
      await expect(insertar({ cut_id: null })).rejects.toMatchObject({ constraint: "cut_event_cut_id_ck" });
      await expect(insertar({ kind: "deshecho", cut_id: null })).rejects.toMatchObject({ constraint: "cut_event_cut_id_ck" });
      await expect(insertar({ kind: "reinicio" })).rejects.toMatchObject({ constraint: "cut_event_cut_id_ck" });
    });

    it("la misma seq en la misma placa falla por cut_event_seq_uq; en otra posición del mismo sha256, no", async () => {
      await insertar({ seq: 1000 });
      await expect(insertar({ seq: 1000 })).rejects.toMatchObject({ constraint: "cut_event_seq_uq" });
      await expect(insertar({ seq: 1000, sheet_position: 2 })).resolves.toBeDefined();
    });

    it("un job_id de otra carpintería falla por cut_event_job_fk", async () => {
      const p = createSqlPersistence(t.db);
      const otra = await p.tenants.ensureErpTenant({ erpTenantId: "5e1a0000-0000-4000-8000-0000000c0036", name: "otra" });
      await expect(insertar({ tenant_id: otra.id })).rejects.toMatchObject({ constraint: "cut_event_job_fk" });
    });

    /** Cambia columnas svg_* del trabajo con SQL directo (sin pasar por setSvg). */
    const svgDirecto = (cambios: Record<string, unknown>) =>
      sql`update job set ${sql.join(Object.entries(cambios).map(([k, v]) => sql`${sql.ref(k)} = ${v}`))} where tenant_id = ${tenantId} and id = ${jobId}`.execute(t.db);

    it("svg_status fuera de ausente, guardado y error falla por job_svg_status_ck; NULL y los tres valores entran", async () => {
      await expect(svgDirecto({ svg_status: "pendiente" })).rejects.toMatchObject({ constraint: "job_svg_status_ck" });
      for (const estado of ["ausente", "error", null]) await expect(svgDirecto({ svg_status: estado })).resolves.toBeDefined();
      await expect(svgDirecto({ svg_status: "guardado", svg_sha256: "e".repeat(64), svg_name: "placas" })).resolves.toBeDefined();
      await svgDirecto({ svg_status: null, svg_sha256: null, svg_name: null });
    });

    it("guardado sin svg_sha256 o sin svg_name falla por job_svg_guardado_ck", async () => {
      await expect(svgDirecto({ svg_status: "guardado", svg_sha256: null, svg_name: "placas" })).rejects.toMatchObject({ constraint: "job_svg_guardado_ck" });
      await expect(svgDirecto({ svg_status: "guardado", svg_sha256: "e".repeat(64), svg_name: null })).rejects.toMatchObject({ constraint: "job_svg_guardado_ck" });
      // error y ausente no exigen sha256 ni nombre.
      await expect(svgDirecto({ svg_status: "error", svg_sha256: null, svg_name: null })).resolves.toBeDefined();
      await svgDirecto({ svg_status: null });
    });

    it("FK sin on delete (revisión U-esquema-cortes): un trabajo con eventos no se borra; abandon lanza TrabajoConEventosDeCorteError y lo deja", async () => {
      await expect(sql`delete from job where tenant_id = ${tenantId} and id = ${jobId}`.execute(t.db)).rejects.toMatchObject({
        code: "23503",
        constraint: "cut_event_job_fk",
      });
      // Un trabajo inProgress (recién reservado) con un evento: abandon sin estado previo lo borraría.
      const p = createSqlPersistence(t.db);
      const { job } = await p.jobs.claim(
        tenantId,
        { envioUuid: "7f6d0000-0000-4000-8000-000000000036", projectId: (await p.jobs.get(tenantId, jobId))!.projectId, model: { sha256: "a".repeat(64), version: 1, name: "m.zip" }, csv: { sha256: "b".repeat(64), version: 1, name: "p.csv" } },
        new Date(0),
      );
      await insertar({ job_id: job.id, seq: 1 });
      const error = await p.jobs.abandon(tenantId, job.id, null).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TrabajoConEventosDeCorteError);
      expect(await p.jobs.get(tenantId, job.id)).toMatchObject({ id: job.id, status: "inProgress" });
    });
  });

  it("las migraciones se pueden deshacer (0003, 0002 y después 0001) en una base sin datos", async () => {
    const otro = await createTestSchema({ migrate: true });
    try {
      await conDdlSerializado(async () => {
        await down0003(otro.db as Kysely<unknown>);
        await down0002(otro.db as Kysely<unknown>);
        await down(otro.db as Kysely<unknown>);
      });
      const { rows } = await sql<{ n: string }>`
        select count(*)::text as n from information_schema.tables
        where table_schema = ${otro.schema} and table_name not like 'kysely_%'`.execute(otro.db);
      expect(rows[0].n).toBe("0");
    } finally {
      await otro.drop();
    }
  });
});
