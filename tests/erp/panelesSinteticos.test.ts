// D-R4-9 (docs/spec-r4-seccion-de-cortes.md §14): el modelo 3D del caso sintético de cortes. DATO SINTÉTICO, NO ES DATO
// REAL: paneles planos con los códigos y medidas de sintetico-listado.csv, generados por scripts/paneles-sinteticos.ts.
// No es un mueble armado ni tiene módulos.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leerCsvDelEnvio } from "@/lib/csv-ocl/envio";
import { cruceErp, defDesdeListadoErp } from "@/lib/erp/defErp";
import { panelesSinteticos } from "../../erp-simulado/panelesSinteticos";
import { loadDaeModel } from "../helpers/loadModel";

const CORTES = path.resolve(__dirname, "..", "fixtures", "cortes");
const DAE = path.join(CORTES, "sintetico-paneles.dae");
const CSV = new Uint8Array(readFileSync(path.join(CORTES, "sintetico-listado.csv")));

function listado() {
  const l = leerCsvDelEnvio(CSV);
  if (!l.ok) throw new Error(l.mensaje);
  return l.listado;
}

describe("dato sintético: sintetico-paneles.dae (D-R4-9)", () => {
  it("es exactamente lo que genera el script desde sintetico-listado.csv (reproducible)", () => {
    expect(readFileSync(DAE, "utf8")).toBe(panelesSinteticos(CSV));
  });

  it("un comentario dentro del archivo dice que es sintético", () => {
    expect(readFileSync(DAE, "utf8")).toMatch(/<!--[^>]*SINTÉTICO[^>]*NO ES DATO REAL[^>]*-->/);
  });

  it("el listado coincide con el modelo: 5 códigos, 6 paneles, con las funciones del visor", () => {
    const modelo = loadDaeModel(DAE);
    expect(modelo.parts.map((p) => p.instanceId).sort()).toEqual([
      "0001-01-M01-C01#1",
      "0001-01-M01-C07#1",
      "0001-01-M01-C07#2",
      "9999-01-M01-C90#1",
      "9999-01-M01-C91#1",
      "9999-01-M01-C92#1",
    ]);
    expect(modelo.excluded).toEqual({ lineObjects: 0, meshesWithoutCode: 0 });
    const def = defDesdeListadoErp(modelo, listado(), { trabajoUuid: "0f1e2d3c-4b5a-4000-8000-000000000001", nombre: "Caso sintético" });
    expect(cruceErp(modelo, def)).toEqual({ coincide: true, diferencias: [] });
  });

  it("son paneles planos y separados: todos apoyados, con el espesor como altura y sin superponerse", () => {
    const cajas = loadDaeModel(DAE).parts.map((p) => p.geometry.boundingBox!);
    for (const c of cajas) {
      expect(c.min.y * 1000).toBeCloseTo(0, 3);
      expect((c.max.y - c.min.y) * 1000).toBeCloseTo(18, 3);
    }
    const enX = [...cajas].sort((a, b) => a.min.x - b.min.x);
    for (let i = 1; i < enX.length; i++) expect(enX[i].min.x).toBeGreaterThan(enX[i - 1].max.x);
  });
});
