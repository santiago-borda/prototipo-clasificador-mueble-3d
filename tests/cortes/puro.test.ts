// R4-18 (docs/spec-r4-seccion-de-cortes.md §10): src/lib/cortes/ es puro. Prueba estática de imports, como PB-13,
// siguiendo la cadena. También: tipos.ts es copia literal del §5.1 (§11).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "..", "..");
const SRC = path.join(RAIZ, "src");
const leer = (nombre: string) => readFileSync(path.join(SRC, nombre), "utf8").replaceAll("\r\n", "\n");

const CORTES = readdirSync(path.join(SRC, "lib", "cortes"))
  .filter((f) => f.endsWith(".ts"))
  .map((f) => `lib/cortes/${f}`);

const sinComentarios = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

/** Especificadores que quedan en tiempo de ejecución (`import type` y `export type` se borran al compilar). */
function especificadores(src: string): string[] {
  const codigo = sinComentarios(src).replace(/\b(?:import|export)\s+type\s[^;]*?from\s*["'][^"']+["'];?/g, "");
  return [...codigo.matchAll(/(?:\bfrom|\bimport|\brequire\()\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);
}

function resolver(desde: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(desde), spec));
  else return null;
  for (const candidato of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base]) {
    try {
      leer(candidato);
      return candidato;
    } catch {
      // se prueba el siguiente
    }
  }
  throw new Error(`No se pudo resolver «${spec}» desde ${desde}`);
}

/** Todo lo que src/lib/cortes/ trae en tiempo de ejecución: archivos de src/ y paquetes. */
function cadena(): { archivos: string[]; paquetes: string[] } {
  const archivos = new Set<string>();
  const paquetes = new Set<string>();
  const pendientes = [...CORTES];
  while (pendientes.length > 0) {
    const nombre = pendientes.pop()!;
    if (archivos.has(nombre)) continue;
    archivos.add(nombre);
    for (const spec of especificadores(leer(nombre))) {
      const destino = resolver(nombre, spec);
      if (destino === null) paquetes.add(spec);
      else pendientes.push(destino);
    }
  }
  return { archivos: [...archivos].sort(), paquetes: [...paquetes].sort() };
}

describe("TR4-18: src/lib/cortes/ es puro", () => {
  it("hay archivos que revisar", () => {
    expect(CORTES).toEqual(expect.arrayContaining(["lib/cortes/tipos.ts", "lib/cortes/xml.ts", "lib/cortes/placa.ts", "lib/cortes/codigos.ts"]));
  });

  it("sin react, three, next, node:* ni ningún otro paquete, tampoco en cadena", () => {
    expect(cadena().paquetes).toEqual([]);
  });

  it("sin src/server/, src/persistence/ ni componentes, tampoco en cadena", () => {
    expect(cadena().archivos.filter((f) => /^(server|persistence|components|app)\//.test(f))).toEqual([]);
  });

  it("sin DOMParser", () => {
    expect(cadena().archivos.filter((f) => /\bDOMParser\b/.test(sinComentarios(leer(f))))).toEqual([]);
  });

  it("tipos.ts no tiene imports", () => {
    expect(especificadores(leer("lib/cortes/tipos.ts"))).toEqual([]);
    expect(sinComentarios(leer("lib/cortes/tipos.ts"))).not.toMatch(/\bimport\b/);
  });

  it("el detector reconoce las formas de import y descarta las de solo tipos y los comentarios", () => {
    const src = `import a from "three";\nimport type { B } from "node:fs";\n// import "next";\nexport { c } from './xml';\nconst d = await import("react");`;
    expect(especificadores(src)).toEqual(["three", "./xml", "react"]);
  });
});

describe("§5.1: tipos.ts es copia literal de la spec", () => {
  it("igual al bloque ts del §5.1, carácter por carácter", () => {
    const spec = readFileSync(path.join(RAIZ, "docs", "spec-r4-seccion-de-cortes.md"), "utf8").replaceAll("\r\n", "\n");
    const bloque = /### 5\.1 [^\n]*\n\n```ts\n([\s\S]*?)```/.exec(spec)?.[1];
    expect(bloque).toBeDefined();
    expect(leer("lib/cortes/tipos.ts")).toBe(bloque);
  });
});
