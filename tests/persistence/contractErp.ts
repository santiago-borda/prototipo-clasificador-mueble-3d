// IE-2, IE-9, IE-10 y TIE-18 (con PB-6 a PB-8): batería de contrato de los repositorios de la integración con el ERP
// (docs/spec-integracion-erp-minima.md v0.3). Igual que contract.ts: una sola batería contra memoria y PostgreSQL.

import { describe, expect, it } from "vitest";
import {
  EventoDeCorteInvalidoError,
  ReferenciaDeOtroTenantError,
  SecuenciaDeCortesDesactualizadaError,
  TenantInexistenteError,
  TenantRequeridoError,
  TrabajoConEventosDeCorteError,
  TrabajoSinCausaError,
  type ClaimJob,
  type JobSvg,
  type NewJob,
  type NuevoEventoCorte,
  type Persistence,
} from "@/persistence/ports";
import type { EventoCorte, RefPlaca } from "@/lib/cortes/tipos";
import type { PersistenceFactory } from "./contract";

const T_A = "5e1a0000-0000-4000-8000-0000000c0001";
const T_B = "5e1a0000-0000-4000-8000-0000000c0002";
const P_UUID = "5e1a0000-0000-4000-8000-000000000142";
const SHA = (c: string) => c.repeat(64);

/** Un reloj que avanza un segundo por llamada: el orden de creación queda claro también en SQL. */
function reloj() {
  let t = Date.parse("2026-11-20T12:00:00.000Z");
  return () => new Date((t += 1000));
}

const trabajo = (projectId: string, extra: Partial<NewJob> = {}): NewJob => ({
  envioUuid: "7f6d0000-0000-4000-8000-000000000001",
  projectId,
  status: "success",
  message: "Modelo y CSV recibidos y verificados.",
  model: { sha256: SHA("a"), version: 3, name: "olmo.zip" },
  csv: { sha256: SHA("b"), version: 1, name: "piezas.csv" },
  ...extra,
});

/** Lo que pide jobs.claim: el trabajo sin estado ni mensaje. */
function reserva(projectId: string, extra: Partial<NewJob> = {}): ClaimJob {
  const { status, message, ...resto } = trabajo(projectId, extra);
  void status;
  void message;
  return resto;
}

async function conDos(p: Persistence) {
  const a = await p.tenants.ensureErpTenant({ erpTenantId: T_A, name: "A" });
  const b = await p.tenants.ensureErpTenant({ erpTenantId: T_B, name: "B" });
  return { a, b };
}

export function erpContract(label: string, factory: PersistenceFactory): void {
  describe(`contrato de la integración con el ERP: ${label}`, () => {
    const abrir = () => factory({ now: reloj() });

    it("IE-9: ensureErpTenant crea la carpintería una vez por erpTenantId; findErpTenant no crea", async () => {
      const p = await abrir();
      try {
        expect(await p.tenants.findErpTenant(T_A)).toBeNull();
        const a = await p.tenants.ensureErpTenant({ erpTenantId: T_A, name: "Casa Mueble" });
        const a2 = await p.tenants.ensureErpTenant({ erpTenantId: T_A, name: "Otro nombre" });
        expect(a2).toEqual(a);
        expect(await p.tenants.findErpTenant(T_A)).toEqual(a);
        expect(await p.tenants.findErpTenant(T_B)).toBeNull();
        await expect(p.tenants.ensureErpTenant({ erpTenantId: "", name: "x" })).rejects.toThrow(TenantRequeridoError);
      } finally {
        await p.close();
      }
    });

    it("IE-9: upsertErpProject crea una vez por carpintería y actualiza código, nombre y fecha; otra carpintería es otro proyecto", async () => {
      const p = await abrir();
      try {
        const { a, b } = await conDos(p);
        const id = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-0142", name: "Cocina", deliveryDate: "2026-12-15" });
        const id2 = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-0142", name: "Cocina integral", deliveryDate: null });
        expect(id2).toBe(id);
        expect(await p.projects.getErpProject(a.id, P_UUID)).toEqual({ id, erpProjectId: P_UUID, code: "P-0142", name: "Cocina integral", deliveryDate: null });
        const enB = await p.projects.upsertErpProject(b.id, { erpProjectId: P_UUID, code: "P-9", name: "Otra", deliveryDate: null });
        expect(enB).not.toBe(id);
        // TIE-18 / PB-6: cada carpintería ve solo los suyos.
        expect((await p.projects.listErpProjects(a.id)).map((x) => x.name)).toEqual(["Cocina integral"]);
        expect((await p.projects.listErpProjects(b.id)).map((x) => x.name)).toEqual(["Otra"]);
        await expect(p.projects.upsertErpProject("no-existe", { erpProjectId: P_UUID, code: "x", name: "x", deliveryDate: null })).rejects.toThrow(TenantInexistenteError);
      } finally {
        await p.close();
      }
    });

    it("IE-2: sesión sin token del ERP; extend corre el vencimiento; revocar es idempotente y extend ya no anda", async () => {
      const p = await abrir();
      try {
        const { a } = await conDos(p);
        const creada = new Date("2026-11-20T12:00:00.000Z");
        const vence = new Date("2026-11-20T12:15:00.000Z");
        await p.sessions.create({ id: "h".repeat(64), tenantId: a.id, erpUserId: "u-1", erpTenantId: T_A, createdAt: creada, expiresAt: vence });
        const s = await p.sessions.get("h".repeat(64));
        expect(s).toEqual({ id: "h".repeat(64), tenantId: a.id, erpUserId: "u-1", erpTenantId: T_A, createdAt: creada, expiresAt: vence, revokedAt: null });
        expect(Object.keys(s!).sort()).toEqual(["createdAt", "erpTenantId", "erpUserId", "expiresAt", "id", "revokedAt", "tenantId"]);
        const nuevo = new Date("2026-11-20T12:30:00.000Z");
        expect(await p.sessions.extend(a.id, "h".repeat(64), nuevo)).toBe(true);
        expect((await p.sessions.get("h".repeat(64)))?.expiresAt).toEqual(nuevo);
        // PB-7: con el tenant equivocado no toca nada.
        expect(await p.sessions.extend("otro", "h".repeat(64), creada)).toBe(false);
        const revocada = new Date("2026-11-20T12:20:00.000Z");
        await p.sessions.revoke("h".repeat(64), revocada);
        await p.sessions.revoke("h".repeat(64), new Date("2026-11-20T13:00:00.000Z"));
        expect((await p.sessions.get("h".repeat(64)))?.revokedAt).toEqual(revocada);
        expect(await p.sessions.extend(a.id, "h".repeat(64), nuevo)).toBe(false);
        expect(await p.sessions.get("x".repeat(64))).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("IE-7 / IE-9: jobs.create es idempotente por (carpintería, envioUuid); otra carpintería con el mismo envioUuid es otro trabajo", async () => {
      const p = await abrir();
      try {
        const { a, b } = await conDos(p);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
        const pb = await p.projects.upsertErpProject(b.id, { erpProjectId: P_UUID, code: "P-1", name: "B", deliveryDate: null });
        const uno = await p.jobs.create(a.id, trabajo(pa, { id: "11111111-0000-4000-8000-000000000001" }));
        expect(uno.created).toBe(true);
        expect(uno.job).toMatchObject({ id: "11111111-0000-4000-8000-000000000001", status: "success", model: { version: 3, name: "olmo.zip" } });
        const otraVez = await p.jobs.create(a.id, trabajo(pa, { id: "22222222-0000-4000-8000-000000000002", status: "failed", message: "x" }));
        expect(otraVez).toEqual({ job: uno.job, created: false });
        const enB = await p.jobs.create(b.id, trabajo(pb, { id: "33333333-0000-4000-8000-000000000003" }));
        expect(enB.created).toBe(true);
        expect(await p.jobs.findByEnvio(a.id, uno.job.envioUuid)).toEqual(uno.job);
        expect(await p.jobs.get(a.id, uno.job.id)).toEqual(uno.job);
        // TIE-17 / PB-7: el trabajo de una carpintería no se lee desde otra.
        expect(await p.jobs.get(b.id, uno.job.id)).toBeNull();
        expect(await p.jobs.get(a.id, enB.job.id)).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("IE-7: claim crea inProgress; failed y inProgress abandonado se toman sobre el mismo id; success y inProgress vigente no se tocan", async () => {
      const p = await abrir();
      try {
        const { a } = await conDos(p);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
        const pedido = reserva(pa, { id: "11111111-0000-4000-8000-000000000001" });
        const ayer = new Date("2000-01-01T00:00:00.000Z"); // nada es más viejo: un inProgress vigente
        const futuro = new Date("2100-01-01T00:00:00.000Z"); // todo es más viejo: un inProgress abandonado

        const uno = await p.jobs.claim(a.id, pedido, ayer);
        expect(uno.outcome).toBe("created");
        expect(uno.job).toMatchObject({ id: pedido.id, status: "inProgress", message: null });
        // Vigente: otro pedido no lo toma.
        const igual = await p.jobs.claim(a.id, { ...pedido, id: "22222222-0000-4000-8000-000000000002" }, ayer);
        expect(igual).toEqual({ job: uno.job, outcome: "existing" });

        // settle a failed: el siguiente claim lo toma sobre el mismo id, con los archivos nuevos.
        const fallado = await p.jobs.settle(a.id, pedido.id!, { status: "failed", message: "sha256 malo" });
        expect(fallado).toMatchObject({ status: "failed", message: "sha256 malo" });
        expect(fallado.updatedAt.getTime()).toBeGreaterThan(uno.job.updatedAt.getTime());
        const nuevo = { ...pedido, id: "33333333-0000-4000-8000-000000000003", model: { sha256: SHA("c"), version: 4, name: "olmo2.zip" } };
        const retry = await p.jobs.claim(a.id, nuevo, ayer);
        expect(retry.outcome).toBe("retry");
        if (retry.outcome === "retry") expect(retry.previous).toEqual({ message: "sha256 malo" });
        expect(retry.job).toMatchObject({ id: pedido.id, status: "inProgress", message: null, model: { sha256: SHA("c"), version: 4, name: "olmo2.zip" } });
        expect(retry.job.createdAt).toEqual(uno.job.createdAt);

        // abandon con previous: vuelve a failed con la causa anterior; sin previous no hay nada que borrar de un trabajo viejo.
        await p.jobs.abandon(a.id, pedido.id!, { message: "sha256 malo" });
        expect(await p.jobs.get(a.id, pedido.id!)).toMatchObject({ status: "failed", message: "sha256 malo" });

        // inProgress abandonado (no se toca desde `staleBefore`): se retoma.
        await p.jobs.claim(a.id, pedido, ayer);
        const retomado = await p.jobs.claim(a.id, pedido, futuro);
        expect(retomado.outcome).toBe("retry");

        // success: ya no se reintenta.
        await p.jobs.settle(a.id, pedido.id!, { status: "success", message: "ok" });
        expect((await p.jobs.claim(a.id, pedido, futuro)).outcome).toBe("existing");
        await expect(p.jobs.settle(a.id, pedido.id!, { status: "success", message: "otra vez" })).rejects.toThrow();
      } finally {
        await p.close();
      }
    });

    it("IE-7: abandon sin previous borra el trabajo recién reservado; settle failed sin mensaje: TrabajoSinCausaError; proyecto ajeno: ReferenciaDeOtroTenantError", async () => {
      const p = await abrir();
      try {
        const { a, b } = await conDos(p);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
        const pedido = reserva(pa, { id: "11111111-0000-4000-8000-000000000001" });
        const ayer = new Date("2000-01-01T00:00:00.000Z");
        await p.jobs.claim(a.id, pedido, ayer);
        await expect(p.jobs.settle(a.id, pedido.id!, { status: "failed", message: " " })).rejects.toThrow(TrabajoSinCausaError);
        await expect(p.jobs.claim(b.id, { ...pedido, envioUuid: "7f6d0000-0000-4000-8000-000000000002" }, ayer)).rejects.toThrow(ReferenciaDeOtroTenantError);
        // Otra carpintería no cierra ni borra el trabajo de A.
        await expect(p.jobs.settle(b.id, pedido.id!, { status: "success", message: "x" })).rejects.toThrow();
        await p.jobs.abandon(b.id, pedido.id!, null);
        expect(await p.jobs.get(a.id, pedido.id!)).not.toBeNull();
        await p.jobs.abandon(a.id, pedido.id!, null);
        expect(await p.jobs.get(a.id, pedido.id!)).toBeNull();
        expect(await p.jobs.findByEnvio(a.id, pedido.envioUuid)).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("UUID del ERP en mayúsculas: carpintería, proyecto, envío y trabajo se guardan y se buscan en minúsculas (el índice único no admite duplicados)", async () => {
      const p = await abrir();
      try {
        const a = await p.tenants.ensureErpTenant({ erpTenantId: T_A.toUpperCase(), name: "A" });
        expect(a.erpTenantId).toBe(T_A);
        expect((await p.tenants.ensureErpTenant({ erpTenantId: T_A, name: "A" })).id).toBe(a.id);
        expect(await p.tenants.findErpTenant(T_A.toUpperCase())).toEqual(a);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID.toUpperCase(), code: "P-1", name: "A", deliveryDate: null });
        expect(await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null })).toBe(pa);
        expect((await p.projects.getErpProject(a.id, P_UUID.toUpperCase()))?.erpProjectId).toBe(P_UUID);
        expect(await p.projects.listErpProjects(a.id)).toHaveLength(1);
        const envio = "7F6D0000-0000-4000-8000-00000000ABCD";
        const uno = await p.jobs.create(a.id, trabajo(pa, { id: "11111111-0000-4000-8000-00000000AAAA", envioUuid: envio }));
        expect(uno.created).toBe(true);
        expect(uno.job.envioUuid).toBe(envio.toLowerCase());
        expect(uno.job.id).toBe("11111111-0000-4000-8000-00000000aaaa");
        expect((await p.jobs.create(a.id, trabajo(pa, { envioUuid: envio.toLowerCase() }))).created).toBe(false);
        expect((await p.jobs.claim(a.id, { ...trabajo(pa, { envioUuid: envio }) }, new Date(0))).outcome).toBe("existing");
        expect(await p.jobs.findByEnvio(a.id, envio)).toEqual(uno.job);
        expect(await p.jobs.get(a.id, uno.job.id.toUpperCase())).toEqual(uno.job);
      } finally {
        await p.close();
      }
    });

    it("failed sin mensaje: TrabajoSinCausaError; proyecto de otra carpintería: ReferenciaDeOtroTenantError", async () => {
      const p = await abrir();
      try {
        const { a, b } = await conDos(p);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
        await expect(p.jobs.create(a.id, trabajo(pa, { status: "failed", message: null }))).rejects.toThrow(TrabajoSinCausaError);
        await expect(p.jobs.create(a.id, trabajo(pa, { status: "failed", message: "  " }))).rejects.toThrow(TrabajoSinCausaError);
        await expect(p.jobs.create(b.id, trabajo(pa))).rejects.toThrow(ReferenciaDeOtroTenantError);
      } finally {
        await p.close();
      }
    });

    it("latestForProject: el último creado, o el último con un estado", async () => {
      const p = await abrir();
      try {
        const { a } = await conDos(p);
        const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
        expect(await p.jobs.latestForProject(a.id, pa)).toBeNull();
        const ok = await p.jobs.create(a.id, trabajo(pa, { id: "11111111-0000-4000-8000-00000000000a", envioUuid: "7f6d0000-0000-4000-8000-00000000000a" }));
        const mal = await p.jobs.create(a.id, trabajo(pa, { id: "11111111-0000-4000-8000-00000000000b", envioUuid: "7f6d0000-0000-4000-8000-00000000000b", status: "failed", message: "sha256" }));
        expect((await p.jobs.latestForProject(a.id, pa))?.id).toBe(mal.job.id);
        expect((await p.jobs.latestForProject(a.id, pa, "success"))?.id).toBe(ok.job.id);
        expect(await p.jobs.latestForProject(a.id, pa, "inProgress")).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("IE-10: el almacén guarda por (carpintería, sha256), es idempotente y una carpintería no lee los archivos de otra", async () => {
      const p = await abrir();
      try {
        const { a, b } = await conDos(p);
        const datos = new Uint8Array([0, 1, 2, 250, 255]);
        await p.almacen.guardar(a.id, SHA("c"), datos);
        await p.almacen.guardar(a.id, SHA("c"), datos);
        expect(await p.almacen.leer(a.id, SHA("c"))).toEqual(datos);
        expect(await p.almacen.leer(b.id, SHA("c"))).toBeNull();
        expect(await p.almacen.leer(a.id, SHA("d"))).toBeNull();
        // Lo leído es una copia: modificarlo no cambia lo guardado.
        const leido = (await p.almacen.leer(a.id, SHA("c")))!;
        leido[0] = 99;
        expect((await p.almacen.leer(a.id, SHA("c")))![0]).toBe(0);
        await expect(p.almacen.guardar("no-existe", SHA("e"), datos)).rejects.toThrow(TenantInexistenteError);
      } finally {
        await p.close();
      }
    });
  });
}

// --- R4 (docs/spec-r4-seccion-de-cortes.md §6.4): eventos de corte y estado del SVG del trabajo --------------------
// TR4-31 a TR4-33. Batería aparte para engancharla primero a memoria: la de PostgreSQL se engancha en sql.test.ts
// cuando exista el repositorio SQL (después de la parada U-esquema-cortes).

const PLACA_SHA = "c".repeat(64);
const placa = (posicion: number, sha256 = PLACA_SHA): RefPlaca => ({ sha256, posicion });

const hecho = (corteId: string, extra: Partial<NuevoEventoCorte> = {}): NuevoEventoCorte => ({
  tipo: "hecho",
  corteId,
  erpUsuario: "sub-ana",
  nombre: "Ana",
  ...extra,
});

/** Un reloj que se pone a mano: la fecha de cada evento es la del servidor (`deps.now`), revisión U-esquema-cortes. */
function relojAMano() {
  let ahora = Date.parse("2026-12-07T14:00:00.000Z");
  return { now: () => new Date(ahora), poner: (iso: string) => void (ahora = Date.parse(iso)) };
}

/** Dos carpinterías, cada una con un proyecto y un trabajo `success`. */
async function conTrabajos(p: Persistence) {
  const { a, b } = await conDos(p);
  const pa = await p.projects.upsertErpProject(a.id, { erpProjectId: P_UUID, code: "P-1", name: "A", deliveryDate: null });
  const pb = await p.projects.upsertErpProject(b.id, { erpProjectId: P_UUID, code: "P-1", name: "B", deliveryDate: null });
  const ja = (await p.jobs.create(a.id, trabajo(pa, { id: "11111111-0000-4000-8000-0000000000c1" }))).job;
  const jb = (await p.jobs.create(b.id, trabajo(pb, { id: "22222222-0000-4000-8000-0000000000c2" }))).job;
  return { a, b, ja, jb };
}

export function cortesContract(label: string, factory: PersistenceFactory): void {
  describe(`contrato de la sección de cortes: ${label}`, () => {
    const abrir = () => factory({ now: reloj() });

    it("TR4-31: append agrega con seq = esperado + 1, con la fecha del servidor, y list devuelve los eventos de la placa por seq", async () => {
      const r = relojAMano();
      const p = await factory({ now: r.now });
      try {
        const { a, ja } = await conTrabajos(p);
        expect(await p.cutEvents.list(a.id, ja.id, placa(1))).toEqual([]);
        r.poner("2026-12-07T14:05:00.000Z");
        const uno = await p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("v:982.0:0.0-1200.0"));
        expect(uno).toEqual({ placa: placa(1), seq: 1, ...hecho("v:982.0:0.0-1200.0"), en: "2026-12-07T14:05:00.000Z" });
        r.poner("2026-12-07T14:06:00.000Z");
        await p.cutEvents.append(a.id, ja.id, placa(1), 1, hecho("h:552.0:0.0-982.0", { erpUsuario: "sub-bruno", nombre: null }));
        r.poner("2026-12-07T14:07:00.000Z");
        await p.cutEvents.append(a.id, ja.id, placa(1), 2, { tipo: "deshecho", corteId: "h:552.0:0.0-982.0", erpUsuario: "sub-ana", nombre: "Ana" });
        r.poner("2026-12-07T14:08:00.000Z");
        await p.cutEvents.append(a.id, ja.id, placa(1), 3, { tipo: "reinicio", corteId: null, erpUsuario: "sub-ana", nombre: null });
        const lista = await p.cutEvents.list(a.id, ja.id, placa(1));
        expect(lista.map((e) => [e.seq, e.tipo, e.corteId, e.erpUsuario, e.nombre, e.en])).toEqual([
          [1, "hecho", "v:982.0:0.0-1200.0", "sub-ana", "Ana", "2026-12-07T14:05:00.000Z"],
          [2, "hecho", "h:552.0:0.0-982.0", "sub-bruno", null, "2026-12-07T14:06:00.000Z"],
          [3, "deshecho", "h:552.0:0.0-982.0", "sub-ana", "Ana", "2026-12-07T14:07:00.000Z"],
          [4, "reinicio", null, "sub-ana", null, "2026-12-07T14:08:00.000Z"],
        ]);
        expect(lista.every((e) => e.placa.sha256 === PLACA_SHA && e.placa.posicion === 1)).toBe(true);
        expect(Object.keys(lista[0]).sort()).toEqual(["corteId", "en", "erpUsuario", "nombre", "placa", "seq", "tipo"]);
      } finally {
        await p.close();
      }
    });

    it("TR4-31 (revisión U-esquema-cortes): la fecha del evento es la del servidor aunque quien llama mande otra", async () => {
      const r = relojAMano();
      const p = await factory({ now: r.now });
      try {
        const { a, ja } = await conTrabajos(p);
        r.poner("2026-12-07T15:00:00.000Z");
        const conFecha = { ...hecho("V1"), en: "1999-01-01T00:00:00.000Z" } as NuevoEventoCorte;
        expect((await p.cutEvents.append(a.id, ja.id, placa(1), 0, conFecha)).en).toBe("2026-12-07T15:00:00.000Z");
        expect((await p.cutEvents.list(a.id, ja.id, placa(1)))[0].en).toBe("2026-12-07T15:00:00.000Z");
      } finally {
        await p.close();
      }
    });

    it("TR4-31: con un esperado que no es la última seq, append lanza SecuenciaDeCortesDesactualizadaError con la seq actual y no agrega nada", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        await p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("V1"));
        for (const esperado of [0, 2, 7]) {
          const error = await p.cutEvents.append(a.id, ja.id, placa(1), esperado, hecho("H1")).catch((e: unknown) => e);
          expect(error).toBeInstanceOf(SecuenciaDeCortesDesactualizadaError);
          expect((error as SecuenciaDeCortesDesactualizadaError).actual).toBe(1);
        }
        expect((await p.cutEvents.list(a.id, ja.id, placa(1))).map((e) => e.seq)).toEqual([1]);
      } finally {
        await p.close();
      }
    });

    it("TR4-31: dos append a la vez con el mismo esperado → uno solo pasa; el otro lanza SecuenciaDeCortesDesactualizadaError(1)", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        const [r1, r2] = await Promise.allSettled([
          p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("V1")),
          p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("H1", { erpUsuario: "sub-bruno" })),
        ]);
        const resultados = [r1, r2];
        expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rechazo = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
        expect(rechazo.reason).toBeInstanceOf(SecuenciaDeCortesDesactualizadaError);
        expect((rechazo.reason as SecuenciaDeCortesDesactualizadaError).actual).toBe(1);
        expect(await p.cutEvents.list(a.id, ja.id, placa(1))).toHaveLength(1);
      } finally {
        await p.close();
      }
    });

    it("TR4-31 (D-R4-4): el mismo sha256 en las posiciones 1 y 2 lleva dos secuencias independientes; otro sha256 en la posición 1, también", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        await p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("V1"));
        await p.cutEvents.append(a.id, ja.id, placa(1), 1, hecho("H1"));
        const otra = await p.cutEvents.append(a.id, ja.id, placa(2), 0, hecho("V2"));
        expect(otra.seq).toBe(1);
        const distinta = await p.cutEvents.append(a.id, ja.id, placa(1, "d".repeat(64)), 0, hecho("V3"));
        expect(distinta.seq).toBe(1);
        expect((await p.cutEvents.list(a.id, ja.id, placa(1))).map((e) => e.corteId)).toEqual(["V1", "H1"]);
        expect((await p.cutEvents.list(a.id, ja.id, placa(2))).map((e) => [e.seq, e.corteId])).toEqual([[1, "V2"]]);
        expect((await p.cutEvents.list(a.id, ja.id, placa(1, "d".repeat(64)))).map((e) => [e.seq, e.corteId])).toEqual([[1, "V3"]]);
      } finally {
        await p.close();
      }
    });

    it("TR4-31 (R4-35): un hecho o un deshecho sin corte, un reinicio con corte y un tipo desconocido no se guardan: EventoDeCorteInvalidoError", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        const casos: [NuevoEventoCorte, string][] = [
          [hecho("V1", { corteId: null }), "cut_event_cut_id_ck"],
          [{ ...hecho("V1"), tipo: "deshecho", corteId: null }, "cut_event_cut_id_ck"],
          [{ ...hecho("V1"), tipo: "reinicio" }, "cut_event_cut_id_ck"],
          [{ ...hecho("V1"), tipo: "marcado" as EventoCorte["tipo"] }, "cut_event_kind_ck"],
        ];
        for (const [ev, restriccion] of casos) {
          const error = await p.cutEvents.append(a.id, ja.id, placa(1), 0, ev).catch((e: unknown) => e);
          expect(error).toBeInstanceOf(EventoDeCorteInvalidoError);
          expect((error as EventoDeCorteInvalidoError).restriccion).toBe(restriccion);
        }
        expect(await p.cutEvents.list(a.id, ja.id, placa(1))).toEqual([]);
      } finally {
        await p.close();
      }
    });

    it("TR4-32 (R4-32): una carpintería no lista ni agrega eventos en el trabajo de otra", async () => {
      const p = await abrir();
      try {
        const { a, b, ja, jb } = await conTrabajos(p);
        await p.cutEvents.append(a.id, ja.id, placa(1), 0, hecho("V1"));
        expect(await p.cutEvents.list(b.id, ja.id, placa(1))).toEqual([]);
        await expect(p.cutEvents.append(b.id, ja.id, placa(1), 0, hecho("V1"))).rejects.toThrow(ReferenciaDeOtroTenantError);
        await expect(p.cutEvents.append(a.id, jb.id, placa(1), 0, hecho("V1"))).rejects.toThrow(ReferenciaDeOtroTenantError);
        await expect(p.cutEvents.append(a.id, "99999999-0000-4000-8000-000000000000", placa(1), 0, hecho("V1"))).rejects.toThrow(ReferenciaDeOtroTenantError);
        await expect(p.cutEvents.append("no-existe", ja.id, placa(1), 0, hecho("V1"))).rejects.toThrow(TenantInexistenteError);
        await expect(p.cutEvents.list("", ja.id, placa(1))).rejects.toThrow(TenantRequeridoError);
        expect((await p.cutEvents.list(a.id, ja.id, placa(1))).map((e) => e.seq)).toEqual([1]);
        expect(await p.cutEvents.list(b.id, jb.id, placa(1))).toEqual([]);
      } finally {
        await p.close();
      }
    });

    it("TR4-32: el trabajo se busca en minúsculas, como jobs.get (IE-I17)", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        await p.cutEvents.append(a.id, ja.id.toUpperCase(), placa(1), 0, hecho("V1"));
        expect((await p.cutEvents.list(a.id, ja.id, placa(1))).map((e) => e.seq)).toEqual([1]);
        expect((await p.cutEvents.list(a.id, ja.id.toUpperCase(), placa(1))).map((e) => e.seq)).toEqual([1]);
      } finally {
        await p.close();
      }
    });

    it("revisión U-esquema-cortes (ASUMIDO): abandon no borra un trabajo con eventos de corte (TrabajoConEventosDeCorteError); sin eventos, sí", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        const conEventos = (await p.jobs.claim(a.id, reserva(ja.projectId, { envioUuid: "7f6d0000-0000-4000-8000-0000000000c3" }), new Date(0))).job;
        await p.cutEvents.append(a.id, conEventos.id, placa(1), 0, hecho("V1"));
        const error = await p.jobs.abandon(a.id, conEventos.id, null).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(TrabajoConEventosDeCorteError);
        expect(await p.jobs.get(a.id, conEventos.id)).toMatchObject({ id: conEventos.id, status: "inProgress" });
        expect(await p.cutEvents.list(a.id, conEventos.id, placa(1))).toHaveLength(1);
        // Sin eventos, abandon borra el trabajo recién reservado, como antes.
        const sinEventos = (await p.jobs.claim(a.id, reserva(ja.projectId, { envioUuid: "7f6d0000-0000-4000-8000-0000000000c4" }), new Date(0))).job;
        await p.jobs.abandon(a.id, sinEventos.id, null);
        expect(await p.jobs.get(a.id, sinEventos.id)).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("TR4-33 (R4-33): un trabajo sin setSvg (anterior a 0003) lee ausente; setSvg / getSvg ida y vuelta en las tres formas; la última gana", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        expect(await p.jobs.getSvg(a.id, ja.id)).toEqual({ estado: "ausente" });
        const formas: JobSvg[] = [
          { estado: "guardado", sha256: "e".repeat(64), nombre: "placas-p0142", version: 7, mensaje: null },
          { estado: "guardado", sha256: "f".repeat(64), nombre: "placas", version: null, mensaje: "Diagrama de placas sin verificar: el ERP no mandó su sha256." },
          { estado: "error", mensaje: "No se pudo descargar el diagrama de placas. Volvé a enviar el proyecto desde el ERP.", sha256: null, nombre: null, version: null },
          { estado: "error", mensaje: "El diagrama de placas no coincide con su sha256. Volvé a enviar el proyecto desde el ERP.", sha256: "0".repeat(64), nombre: "placas", version: 2 },
          { estado: "ausente" },
        ];
        for (const svg of formas) {
          await p.jobs.setSvg(a.id, ja.id, svg);
          expect(await p.jobs.getSvg(a.id, ja.id)).toEqual(svg);
          expect(await p.jobs.getSvg(a.id, ja.id.toUpperCase())).toEqual(svg);
        }
      } finally {
        await p.close();
      }
    });

    it("TR4-33: Job no cambia: jobs.get, findByEnvio y latestForProject dan lo mismo antes y después de setSvg", async () => {
      const p = await abrir();
      try {
        const { a, ja } = await conTrabajos(p);
        const antes = await p.jobs.get(a.id, ja.id);
        await p.jobs.setSvg(a.id, ja.id, { estado: "guardado", sha256: "e".repeat(64), nombre: "placas", version: 1, mensaje: null });
        expect(await p.jobs.get(a.id, ja.id)).toEqual(antes);
        expect(await p.jobs.findByEnvio(a.id, ja.envioUuid)).toEqual(antes);
        expect(await p.jobs.latestForProject(a.id, ja.projectId)).toEqual(antes);
        expect(Object.keys(antes!).sort()).toEqual(["createdAt", "csv", "envioUuid", "id", "message", "model", "projectId", "status", "updatedAt"]);
      } finally {
        await p.close();
      }
    });

    it("TR4-33: setSvg y getSvg sobre el trabajo de otra carpintería (o inexistente) lanzan ReferenciaDeOtroTenantError y no tocan nada", async () => {
      const p = await abrir();
      try {
        const { a, b, ja } = await conTrabajos(p);
        const svg: JobSvg = { estado: "guardado", sha256: "e".repeat(64), nombre: "placas", version: 1, mensaje: null };
        await expect(p.jobs.setSvg(b.id, ja.id, svg)).rejects.toThrow(ReferenciaDeOtroTenantError);
        await expect(p.jobs.getSvg(b.id, ja.id)).rejects.toThrow(ReferenciaDeOtroTenantError);
        await expect(p.jobs.setSvg(a.id, "99999999-0000-4000-8000-000000000000", svg)).rejects.toThrow(ReferenciaDeOtroTenantError);
        expect(await p.jobs.getSvg(a.id, ja.id)).toEqual({ estado: "ausente" });
      } finally {
        await p.close();
      }
    });
  });
}
