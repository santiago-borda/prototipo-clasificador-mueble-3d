// Regenera tests/fixtures/cortes/sintetico-paneles.dae (D-R4-9: modelo del caso sintético de cortes; NO ES DATO REAL).
//   npx vite-node -c vitest.config.ts scripts/paneles-sinteticos.ts
// Sin script de npm a propósito: R4 no toca package.json (R4-63). La prueba tests/erp/panelesSinteticos.test.ts falla
// si el archivo versionado no es el que sale de acá.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { panelesSinteticos } from "../erp-simulado/panelesSinteticos";

const carpeta = path.resolve(process.cwd(), "tests", "fixtures", "cortes");
const csv = new Uint8Array(readFileSync(path.join(carpeta, "sintetico-listado.csv")));
const salida = path.join(carpeta, "sintetico-paneles.dae");
writeFileSync(salida, panelesSinteticos(csv), "utf8");
console.log(`Escrito ${path.relative(process.cwd(), salida)} (fixture sintético, no es dato real).`);
