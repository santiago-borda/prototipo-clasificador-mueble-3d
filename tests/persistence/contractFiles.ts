// S3-D5, F3, F4 (docs/spec-s3-almacenamiento-archivos.md v0.2): batería de contrato de `FileRepository` (tabla
// `stored_file`), contra memoria y PostgreSQL, como contract.ts y contractErp.ts.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createFileAlmacen } from "@/files/almacen";
import { ArchivoDemasiadoGrandeError, TipoNoPermitidoError } from "@/files/errors";
import { createMemoryFileStore } from "@/files/memory";
import { Sha256InvalidoError, TenantInexistenteError, type Almacen, type NewStoredFile, type Persistence } from "@/persistence/ports";
import type { PersistenceFactory } from "./contract";

const SHA = (c: string) => c.repeat(64);

const archivo = (tenantId: string, extra: Partial<NewStoredFile> = {}): NewStoredFile => ({
  id: "f0000000-0000-4000-8000-000000000001",
  sha256: SHA("a"),
  bytes: 12,
  contentType: "application/zip",
  kind: "zip",
  originalName: "olmo.zip",
  storageKey: `t/${tenantId}/archivos/${SHA("a")}`,
  uploadedBy: "erp",
  ...extra,
});

export function filesContract(label: string, factory: PersistenceFactory): void {
  describe(`contrato de stored_file (S3): ${label}`, () => {
    it("insert, get y findBySha256; el mismo sha256 dos veces en una carpintería es una sola fila (F4)", async () => {
      const p = await factory({ now: () => new Date("2026-11-21T12:00:00.000Z") });
      try {
        const a = await p.tenants.create({ name: "A" });
        const meta = await p.files.insert(a.id, archivo(a.id));
        expect(meta).toEqual({ ...archivo(a.id), createdAt: new Date("2026-11-21T12:00:00.000Z") });
        expect(await p.files.get(a.id, meta.id)).toEqual(meta);
        expect(await p.files.findBySha256(a.id, SHA("a"))).toEqual(meta);
        expect(await p.files.findBySha256(a.id, SHA("b"))).toBeNull();
        // Otro id con el mismo contenido: devuelve la fila que ya estaba.
        const otra = await p.files.insert(a.id, archivo(a.id, { id: "f0000000-0000-4000-8000-000000000002", originalName: "otro.zip" }));
        expect(otra).toEqual(meta);
        expect(await p.files.get(a.id, "f0000000-0000-4000-8000-000000000002")).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("F3: la carpintería B no ve los archivos de la A; en B el mismo contenido es otra fila", async () => {
      const p = await factory();
      try {
        const a = await p.tenants.create({ name: "A" });
        const b = await p.tenants.create({ name: "B" });
        const enA = await p.files.insert(a.id, archivo(a.id));
        expect(await p.files.get(b.id, enA.id)).toBeNull();
        expect(await p.files.findBySha256(b.id, SHA("a"))).toBeNull();
        const enB = await p.files.insert(b.id, archivo(b.id, { id: "f0000000-0000-4000-8000-00000000000b" }));
        expect(enB.storageKey).toBe(`t/${b.id}/archivos/${SHA("a")}`);
        expect(await p.files.get(a.id, enB.id)).toBeNull();
      } finally {
        await p.close();
      }
    });

    it("carpintería inexistente: TenantInexistenteError; dos inserts del mismo contenido a la vez dan la misma fila", async () => {
      const p = await factory();
      try {
        await expect(p.files.insert("no-existe", archivo("no-existe"))).rejects.toThrow(TenantInexistenteError);
        const a = await p.tenants.create({ name: "A" });
        const [x, y] = await Promise.all([
          p.files.insert(a.id, archivo(a.id, { id: "f0000000-0000-4000-8000-0000000000c1", sha256: SHA("c"), storageKey: `t/${a.id}/archivos/${SHA("c")}` })),
          p.files.insert(a.id, archivo(a.id, { id: "f0000000-0000-4000-8000-0000000000c2", sha256: SHA("c"), storageKey: `t/${a.id}/archivos/${SHA("c")}` })),
        ]);
        expect(x).toEqual(y);
      } finally {
        await p.close();
      }
    });
  });
}

// --- R4 §6.4 (R4-34): el diagrama de placas en el almacén --------------------------------------------------------------
// `svgPlacas` llega como zip (varios .svg) o como un SVG suelto. Se guarda con la clase `svg` y se lee por
// (tenantId, sha256 de los bytes descargados), en los dos almacenes: la tabla file_content (FILE_STORE vacía) y
// FileStore + stored_file (blob o local).

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
/** Los bytes en hexadecimal (el TextEncoder de jsdom da un Uint8Array de otro realm: toEqual no los compara). */
const hex = (b: Uint8Array | null) => (b === null ? null : Buffer.from(b).toString("hex"));
const SVG_SUELTO = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="2750mm" height="1830mm"><g id="OCL_CUT"/></svg>');
/** Un zip mínimo: entrada local («PK») y fin de directorio central. Para el almacén alcanza la firma. */
const ZIP_PLACAS = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(26).fill(0), 0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]);

export function almacenSvgContract(label: string, factory: PersistenceFactory): void {
  describe(`TR4-34 (R4-34): el diagrama de placas en el almacén: ${label}`, () => {
    const casos: [string, (p: Persistence) => Almacen][] = [
      ["tabla file_content (FILE_STORE vacía)", (p) => p.almacen],
      ["FileStore + stored_file (blob o local)", (p) => createFileAlmacen({ store: createMemoryFileStore(), files: p.files }, { svgMaxBytes: 5 * 1024 * 1024 })],
    ];
    for (const [nombre, almacenDe] of casos) {
      it(`${nombre}: R4-D, un sha256 que no es hexadecimal de 64 en minúsculas lanza Sha256InvalidoError al guardar y al leer`, async () => {
        const p = await factory();
        try {
          const a = await p.tenants.create({ name: "A" });
          const almacen = almacenDe(p);
          const bueno = sha256(SVG_SUELTO);
          for (const malo of [bueno.toUpperCase(), `${bueno.slice(0, 63)}A`, bueno.slice(0, 63), `${bueno}0`, ` ${bueno}`, ""]) {
            await expect(almacen.guardar(a.id, malo, SVG_SUELTO, "svg")).rejects.toThrow(Sha256InvalidoError);
            await expect(almacen.leer(a.id, malo)).rejects.toThrow(Sha256InvalidoError);
          }
          // Nada quedó guardado con ninguno de esos: el bueno sigue sin estar.
          expect(await almacen.leer(a.id, bueno)).toBeNull();
          await almacen.guardar(a.id, bueno, SVG_SUELTO, "svg");
          expect(hex(await almacen.leer(a.id, bueno))).toBe(hex(SVG_SUELTO));
        } finally {
          await p.close();
        }
      });

      it(`${nombre}: ida y vuelta del zip y del SVG suelto por (tenantId, sha256); otra carpintería lee null`, async () => {
        const p = await factory();
        try {
          const a = await p.tenants.create({ name: "A" });
          const b = await p.tenants.create({ name: "B" });
          const almacen = almacenDe(p);
          for (const bytes of [ZIP_PLACAS, SVG_SUELTO]) {
            await almacen.guardar(a.id, sha256(bytes), bytes, "svg");
            expect(hex(await almacen.leer(a.id, sha256(bytes)))).toBe(hex(bytes));
            expect(await almacen.leer(b.id, sha256(bytes))).toBeNull();
          }
        } finally {
          await p.close();
        }
      });
    }

    it("FileStore + stored_file: el zip queda como zip (application/zip) y el SVG suelto como svg (image/svg+xml)", async () => {
      const p = await factory();
      try {
        const a = await p.tenants.create({ name: "A" });
        const almacen = createFileAlmacen({ store: createMemoryFileStore(), files: p.files });
        await almacen.guardar(a.id, sha256(ZIP_PLACAS), ZIP_PLACAS, "svg");
        await almacen.guardar(a.id, sha256(SVG_SUELTO), SVG_SUELTO, "svg");
        expect(await p.files.findBySha256(a.id, sha256(ZIP_PLACAS))).toMatchObject({ kind: "zip", contentType: "application/zip", originalName: "placas.zip" });
        expect(await p.files.findBySha256(a.id, sha256(SVG_SUELTO))).toMatchObject({ kind: "svg", contentType: "image/svg+xml", originalName: "placas.svg" });
      } finally {
        await p.close();
      }
    });

    it("FileStore + stored_file: svgMaxBytes vale para las dos formas; un SVG con bytes nulos no es un SVG; sin tope propio, 5 MB", async () => {
      const p = await factory();
      try {
        const a = await p.tenants.create({ name: "A" });
        const store = createMemoryFileStore();
        const chico = createFileAlmacen({ store, files: p.files }, { svgMaxBytes: 64, zipMaxBytes: 1000, csvMaxBytes: 1000 });
        await expect(chico.guardar(a.id, sha256(SVG_SUELTO), SVG_SUELTO, "svg")).rejects.toThrow(ArchivoDemasiadoGrandeError);
        const zipGrande = new Uint8Array([...ZIP_PLACAS, ...new Array(64).fill(0)]);
        await expect(chico.guardar(a.id, sha256(zipGrande), zipGrande, "svg")).rejects.toThrow(ArchivoDemasiadoGrandeError);
        const almacen = createFileAlmacen({ store, files: p.files });
        const conNulo = new Uint8Array([...SVG_SUELTO.subarray(0, 10), 0, ...SVG_SUELTO.subarray(10)]);
        await expect(almacen.guardar(a.id, sha256(conNulo), conNulo, "svg")).rejects.toThrow(TipoNoPermitidoError);
        const seisMb = new Uint8Array(5 * 1024 * 1024 + 1).fill(0x20);
        await expect(almacen.guardar(a.id, sha256(seisMb), seisMb, "svg")).rejects.toThrow(ArchivoDemasiadoGrandeError);
        expect(await p.files.findBySha256(a.id, sha256(SVG_SUELTO))).toBeNull();
      } finally {
        await p.close();
      }
    });
  });
}
