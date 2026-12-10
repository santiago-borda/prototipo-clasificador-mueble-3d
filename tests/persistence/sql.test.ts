// S2: la batería de contrato contra PostgreSQL (ADR-002, decisión 5). Cada prueba usa un esquema propio y lo borra.
// Sin TEST_DATABASE_URL se saltea y lo dice (como las pruebas del segundo fixture).

import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { SecuenciaDeCortesDesactualizadaError } from "@/persistence/ports";
import { createSqlPersistence } from "@/persistence/sql";
import { persistenceContract, type PersistenceFactory } from "./contract";
import { cortesContract, erpContract } from "./contractErp";
import { almacenSvgContract, filesContract } from "./contractFiles";
import { AVISO_SIN_BASE, createTestSchema, TEST_DATABASE_URL, type TestSchema } from "./postgres";

if (!TEST_DATABASE_URL) {
  describe("contrato de persistencia: PostgreSQL", () => {
    it.skip(AVISO_SIN_BASE, () => {});
  });
} else {
  const abiertos = new Set<TestSchema>();

  const fabrica: PersistenceFactory = async (overrides) => {
    const schema = await createTestSchema({ migrate: true });
    abiertos.add(schema);
    return {
      ...createSqlPersistence(schema.db, overrides),
      async close() {
        abiertos.delete(schema);
        await schema.drop();
      },
    };
  };
  persistenceContract("PostgreSQL", fabrica);
  erpContract("PostgreSQL", fabrica);
  filesContract("PostgreSQL", fabrica);
  almacenSvgContract("PostgreSQL", fabrica);
  cortesContract("PostgreSQL", fabrica);

  // El contrato lanza dos append en paralelo, pero no garantiza que los dos lean antes de que alguno inserte: el segundo
  // suele frenarse en la lectura previa. Acá se fuerza el choque contra cut_event_seq_uq: otra conexión inserta la seq 1
  // sin confirmar, y recién se confirma cuando el insert de append quedó esperando ese lock.
  describe("TR4-31 (PostgreSQL): dos append que leyeron la misma seq", () => {
    it("el que pierde en cut_event_seq_uq lanza SecuenciaDeCortesDesactualizadaError(1) y la conexión sigue sirviendo", async () => {
      const schema = await createTestSchema({ migrate: true });
      abiertos.add(schema);
      const p = createSqlPersistence(schema.db);
      const tenant = await p.tenants.ensureErpTenant({ erpTenantId: "5e1a0000-0000-4000-8000-0000000c0031", name: "TR4-31" });
      const projectId = await p.projects.upsertErpProject(tenant.id, { erpProjectId: "5e1a0000-0000-4000-8000-000000000031", code: "P-31", name: "TR4-31", deliveryDate: null });
      const { job } = await p.jobs.create(tenant.id, {
        envioUuid: "7f6d0000-0000-4000-8000-000000000031",
        projectId,
        status: "success",
        message: "ok",
        model: { sha256: "a".repeat(64), version: 1, name: "m.zip" },
        csv: { sha256: "b".repeat(64), version: 1, name: "p.csv" },
      });
      const placa = { sha256: "c".repeat(64), posicion: 1 };
      const ev = { tipo: "hecho", corteId: "V1", erpUsuario: "sub-ana", nombre: null } as const;

      let perdedor: Promise<unknown> = Promise.resolve();
      await schema.db.transaction().execute(async (trx) => {
        await trx
          .insertInto("cut_event")
          .values({ tenant_id: tenant.id, id: "otro", job_id: job.id, sheet_sha256: placa.sha256, sheet_position: 1, seq: 1, kind: "hecho", cut_id: "H1", erp_user_id: "sub-bruno", display_name: null, occurred_at: new Date() })
          .execute();
        const { rows: propio } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(trx);
        perdedor = p.cutEvents.append(tenant.id, job.id, placa, 0, ev).catch((e: unknown) => e);
        for (let intento = 0; ; intento++) {
          // Desde otra conexión: dentro de una transacción, pg_stat_activity queda congelada en su primera lectura.
          const { rows } = await sql<{ n: number }>`select count(*)::int as n from pg_stat_activity where ${propio[0].pid}::int = any(pg_blocking_pids(pid))`.execute(schema.db);
          if (rows[0].n > 0) break;
          if (intento >= 200) throw new Error("append no llegó a bloquearse en el insert");
          await new Promise((listo) => setTimeout(listo, 20));
        }
      });

      const error = await perdedor;
      expect(error).toBeInstanceOf(SecuenciaDeCortesDesactualizadaError);
      expect((error as SecuenciaDeCortesDesactualizadaError).actual).toBe(1);
      expect((await p.cutEvents.append(tenant.id, job.id, placa, 1, ev)).seq).toBe(2);
      abiertos.delete(schema);
      await schema.drop();
    });
  });

  // Si una prueba falló antes de cerrar, su esquema se borra acá.
  afterAll(async () => {
    for (const schema of abiertos) await schema.drop().catch(() => {});
  });
}
