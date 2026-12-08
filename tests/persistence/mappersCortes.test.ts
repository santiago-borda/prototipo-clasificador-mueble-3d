// R4 §6.4: fila ↔ dominio de las columnas svg_* de job y de cut_event (src/persistence/mappersErp.ts). Puro: corre
// siempre. Lo que cumple los CHECK ya lo prueba el contrato contra memoria y PostgreSQL; acá, las filas que la base
// admite pero el dominio no (una fila escrita a mano o por otra versión) y la ida y vuelta.

import { describe, expect, it } from "vitest";
import { toCutEventRow, toEventoCorte, toJobSvg, toJobSvgColumns } from "@/persistence/mappersErp";
import { DocumentoInvalidoError, type JobSvg } from "@/persistence/ports";
import type { CutEventRow, JobSvgColumns } from "@/persistence/rows";

const nulas: JobSvgColumns = { svg_status: null, svg_sha256: null, svg_name: null, svg_version: null, svg_message: null };

describe("R4 §6.4: toJobSvg y toJobSvgColumns", () => {
  it("NULL en svg_status (trabajo anterior a 0003) se lee ausente", () => {
    expect(toJobSvg(nulas)).toEqual({ estado: "ausente" });
  });

  it("ida y vuelta de las tres formas; ausente deja las otras columnas en NULL", () => {
    const formas: JobSvg[] = [
      { estado: "ausente" },
      { estado: "guardado", sha256: "e".repeat(64), nombre: "placas", version: 7, mensaje: null },
      { estado: "guardado", sha256: "e".repeat(64), nombre: "placas", version: null, mensaje: "sin verificar" },
      { estado: "error", mensaje: "No se pudo descargar.", sha256: null, nombre: null, version: null },
      { estado: "error", mensaje: "No coincide.", sha256: "0".repeat(64), nombre: "placas", version: 2 },
    ];
    for (const svg of formas) expect(toJobSvg(toJobSvgColumns(svg))).toEqual(svg);
    expect(toJobSvgColumns({ estado: "ausente" })).toEqual({ ...nulas, svg_status: "ausente" });
  });

  it("svg_status desconocido, guardado sin sha256 o sin nombre y error sin mensaje: DocumentoInvalidoError", () => {
    const malas: [JobSvgColumns, string][] = [
      [{ ...nulas, svg_status: "pendiente" }, "job.svg_status"],
      [{ ...nulas, svg_status: "guardado", svg_name: "placas" }, "job.svg_sha256"],
      [{ ...nulas, svg_status: "guardado", svg_sha256: "e".repeat(64) }, "job.svg_name"],
      [{ ...nulas, svg_status: "error" }, "job.svg_message"],
    ];
    for (const [fila, campo] of malas) {
      const error = (() => {
        try {
          toJobSvg(fila);
        } catch (e) {
          return e;
        }
      })();
      expect(error, campo).toBeInstanceOf(DocumentoInvalidoError);
      expect(String((error as Error).message), campo).toContain(campo);
    }
  });
});

describe("R4 §6.4: toCutEventRow y toEventoCorte", () => {
  const fila: CutEventRow = {
    tenant_id: "t-1",
    id: "e-1",
    job_id: "j-1",
    sheet_sha256: "c".repeat(64),
    sheet_position: 2,
    seq: 3,
    kind: "hecho",
    cut_id: "v:982.0:0.0-1200.0",
    erp_user_id: "sub-ana",
    display_name: "Ana",
    occurred_at: new Date("2026-12-07T14:05:00.000Z"),
  };

  it("ida y vuelta: la placa es (sheet_sha256, sheet_position) y `en` la fecha en ISO", () => {
    const ev = toEventoCorte(fila);
    expect(ev).toEqual({
      placa: { sha256: "c".repeat(64), posicion: 2 },
      seq: 3,
      tipo: "hecho",
      corteId: "v:982.0:0.0-1200.0",
      erpUsuario: "sub-ana",
      nombre: "Ana",
      en: "2026-12-07T14:05:00.000Z",
    });
    const { tipo, corteId, erpUsuario, nombre } = ev;
    expect(toCutEventRow({ tenantId: "t-1", id: "e-1", jobId: "j-1", placa: ev.placa, seq: 3, ev: { tipo, corteId, erpUsuario, nombre }, en: fila.occurred_at })).toEqual(fila);
  });

  it("un kind fuera de hecho, deshecho y reinicio: DocumentoInvalidoError", () => {
    expect(() => toEventoCorte({ ...fila, kind: "marcado" })).toThrow(DocumentoInvalidoError);
  });
});
