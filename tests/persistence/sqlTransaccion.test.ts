// @vitest-environment node
// R4-D (pedido de la sesión, a raíz de la revisión del 10/12 de R4-C): `createSqlPersistence` no acepta una
// transacción de Kysely. Sus funciones abren transacciones propias y `cutEvents.append` traduce la violación de
// `cut_event_seq_uq` a `SecuenciaDeCortesDesactualizadaError`: dentro de una transacción ajena, PostgreSQL la dejaría
// abortada (haría falta un savepoint). Sin base: Kysely con DummyDriver (no ejecuta nada).

import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from "kysely";
import { describe, expect, it } from "vitest";
import { TransaccionNoAdmitidaError } from "@/persistence/ports";
import { createSqlPersistence } from "@/persistence/sql";
import type { Database } from "@/persistence/sql/connection";

function dbFicticia(): Kysely<Database> {
  return new Kysely<Database>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
}

describe("R4-D: createSqlPersistence rechaza una transacción de Kysely", () => {
  it("con una transacción lanza TransaccionNoAdmitidaError; con la base (Kysely) no", async () => {
    const db = dbFicticia();
    try {
      expect(() => createSqlPersistence(db)).not.toThrow();
      let lanzado: unknown = null;
      await db.transaction().execute(async (trx) => {
        try {
          createSqlPersistence(trx);
        } catch (e) {
          lanzado = e;
        }
      });
      expect(lanzado).toBeInstanceOf(TransaccionNoAdmitidaError);
      expect((lanzado as Error).name).toBe("TransaccionNoAdmitidaError");
    } finally {
      await db.destroy();
    }
  });
});
