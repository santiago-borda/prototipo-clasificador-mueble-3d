// @vitest-environment node
// IE-7 / TIE-14 (lectura del zip, node:zlib), IE-7 (descarga con tope) e IE-13 (ERP simulado y anfitrión).
// Sin red: el fetch se inyecta.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DescargaFallida } from "@/server/erp/errores";
import { descargar, motivoUrlRechazada } from "@/server/erp/descarga";
import { extraerDae, leerZip, rutaInsegura, ZipInvalidoError, type MotivoZipInvalido } from "@/server/erp/zip";
import { crearErpSimulado } from "../../erp-simulado/erp";
import { crearZip } from "../../erp-simulado/zip";
import { ANA, BASE_ERP, CARLA, CASO_SINTETICO, crearEntorno, DAE_OLMO, P_OLMO, P_OTRA, P_SINTETICO, SVGS_SINTETICOS, UCP } from "../helpers/erp";

function motivo(fn: () => unknown): MotivoZipInvalido | "sin-error" {
  try {
    fn();
    return "sin-error";
  } catch (e) {
    if (e instanceof ZipInvalidoError) return e.motivo;
    throw e;
  }
}

describe("TIE-14: zip inválido rechazado con error con nombre", () => {
  const opts = { maxBytes: 1024 * 1024 };

  it("un zip válido (deflate y sin compresión) se lee y el .dae sale igual al original", () => {
    for (const metodo of [0, 8] as const) {
      const zip = crearZip([{ nombre: "Olmo/olmo.dae", datos: DAE_OLMO, metodo }, { nombre: "leeme.txt", datos: "hola" }]);
      const dae = extraerDae(zip, opts);
      expect(dae.nombre).toBe("Olmo/olmo.dae");
      expect(Buffer.from(dae.bytes).equals(Buffer.from(DAE_OLMO))).toBe(true);
    }
  });

  it("con dos .dae se toma el primero por nombre (ASUMIDO)", () => {
    const zip = crearZip([{ nombre: "b.dae", datos: "<b/>" }, { nombre: "a.DAE", datos: "<a/>" }]);
    expect(extraerDae(zip, opts).nombre).toBe("a.DAE");
  });

  it.each([
    ["sin .dae", () => crearZip([{ nombre: "modelo.skp", datos: "x" }]), "sin-dae"],
    ["vacío", () => crearZip([]), "sin-dae"],
    ["con ..", () => crearZip([{ nombre: "../evil.dae", datos: "<a/>" }]), "ruta-insegura"],
    ["con .. en el medio", () => crearZip([{ nombre: "a/../../evil.dae", datos: "<a/>" }]), "ruta-insegura"],
    ["ruta absoluta", () => crearZip([{ nombre: "/etc/evil.dae", datos: "<a/>" }]), "ruta-insegura"],
    ["unidad de Windows", () => crearZip([{ nombre: "C:/evil.dae", datos: "<a/>" }]), "ruta-insegura"],
    ["barra invertida", () => crearZip([{ nombre: "..\\evil.dae", datos: "<a/>" }]), "ruta-insegura"],
    ["cifrado", () => crearZip([{ nombre: "a.dae", datos: "<a/>", cifrada: true }]), "cifrado"],
    ["no es un zip", () => new TextEncoder().encode("esto no es un zip, es texto suelto"), "formato"],
  ])("%s", (_caso, zip, esperado) => {
    expect(motivo(() => extraerDae(zip(), opts))).toBe(esperado);
  });

  it("demasiado grande: el zip, o lo que declara descomprimido (bomba)", () => {
    const zip = crearZip([{ nombre: "a.dae", datos: "x".repeat(5000) }]);
    expect(motivo(() => extraerDae(zip, { maxBytes: 100 }))).toBe("demasiado-grande"); // el zip pesa > 100
    const bomba = crearZip([{ nombre: "a.dae", datos: "x".repeat(200_000) }]); // ~200 bytes comprimido
    expect(bomba.length).toBeLessThan(2000);
    expect(motivo(() => extraerDae(bomba, { maxBytes: 10_000 }))).toBe("demasiado-grande");
  });

  it("CRC o tamaño que no coinciden: formato", () => {
    const zip = crearZip([{ nombre: "a.dae", datos: "<a>hola</a>", metodo: 0 }]);
    const roto = zip.slice();
    roto[30 + "a.dae".length] ^= 0xff; // primer byte de los datos
    expect(motivo(() => leerZip(roto, opts))).toBe("formato");
  });

  it("rutaInsegura", () => {
    expect(rutaInsegura("Olmo/olmo.dae")).toBe(false);
    expect(rutaInsegura("a..b/c.dae")).toBe(false);
    for (const r of ["", "..", "a/..", "/a", "\\a", "C:a", "a\0b"]) expect(rutaInsegura(r), r).toBe(true);
  });

});

describe("IE-7: descarga de las URLs firmadas", () => {
  it("motivoUrlRechazada: https, sin credenciales y de un origen de la lista (http solo en el simulado)", () => {
    const lista = ["https://blob.example"];
    expect(motivoUrlRechazada("https://blob.example/a/modelo.zip?sig=x", lista)).toBeNull();
    expect(motivoUrlRechazada("https://blob.example:8443/a.zip", lista)).toBe("origen-no-permitido");
    expect(motivoUrlRechazada("https://blob.example.evil.example/a.zip", lista)).toBe("origen-no-permitido");
    expect(motivoUrlRechazada("http://blob.example/a.zip", lista)).toBe("no-es-https");
    expect(motivoUrlRechazada("https://blob.example/a.zip", [])).toBe("sin-origenes-configurados");
    expect(motivoUrlRechazada("file:///etc/passwd", lista)).toBe("no-es-https");
    expect(motivoUrlRechazada("http://127.0.0.1:4010/blob/x", ["http://127.0.0.1:4010"], { permitirHttp: true })).toBeNull();
  });

  it("corta un cuerpo más grande que el tope (aunque no declare Content-Length) y clasifica los fallos", async () => {
    const grande = () =>
      new Response(
        new ReadableStream({
          start(c) {
            for (let i = 0; i < 10; i += 1) c.enqueue(new Uint8Array(1000));
            c.close();
          },
        }),
      );
    await expect(descargar("https://b.example/x", { archivo: "modelo", maxBytes: 5000, timeoutMs: 1000, fetchImpl: async () => grande() })).rejects.toMatchObject({
      detalle: "demasiado-grande",
    });
    expect(await descargar("https://b.example/x", { archivo: "csv", maxBytes: 20_000, timeoutMs: 1000, fetchImpl: async () => grande() })).toHaveLength(10_000);
    const fallo = (fetchImpl: typeof fetch) => descargar("https://b.example/x", { archivo: "csv", maxBytes: 10, timeoutMs: 50, fetchImpl }).catch((e: DescargaFallida) => e);
    expect(await fallo(async () => Promise.reject(new TypeError("fetch failed")))).toMatchObject({ detalle: "red", reintentable: true });
    const http = await fallo(async () => new Response("", { status: 403 }));
    expect(http).toMatchObject({ detalle: "http-403", reintentable: false });
    expect(await fallo(async () => new Response("", { status: 503 }))).toMatchObject({ reintentable: true });
    const lento = await fallo(
      (_u, init) => new Promise((_ok, mal) => (init?.signal as AbortSignal).addEventListener("abort", () => mal(new Error("abort")))),
    );
    expect(lento).toMatchObject({ detalle: "tiempo-agotado", reintentable: true });
    // El mensaje no lleva la URL (su query es una credencial).
    expect((http as Error).message).not.toContain("b.example");
  });
});

// Cambia siempre el primer carácter de la firma: si ya es "X", pone "Y".
const alterarFirma = (url: string) => url.replace(/sig=(.)/, (_, c: string) => (c === "X" ? "sig=Y" : "sig=X"));

describe("IE-13: ERP simulado", () => {
  it("la alteración de la firma cambia la URL aunque empiece con X", () => {
    for (const firma of ["Xabc", "Yabc", "abc"]) {
      const url = `${BASE_ERP}/blob/olmo.zip?exp=1&sig=${firma}`;
      expect(alterarFirma(url), firma).not.toBe(url);
    }
  });

  it("sirve el descubrimiento y el JWKS (RS256, sin clave privada)", async () => {
    const { sim } = crearEntorno();
    const desc = await (await sim.manejar(new Request(`${BASE_ERP}/.well-known/openid-configuration`))).json();
    expect(desc).toMatchObject({ issuer: `${BASE_ERP}/`, jwks_uri: `${BASE_ERP}/.well-known/jwks` });
    const { keys } = (await (await sim.manejar(new Request(`${BASE_ERP}/.well-known/jwks`))).json()) as { keys: Record<string, unknown>[] };
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ kty: "RSA", alg: "RS256", use: "sig" });
    expect(keys[0]).not.toHaveProperty("d");
  });

  it("login (guía §1): data.accessToken con email o nombre de usuario; credenciales malas, 401 sin token", async () => {
    const { sim, deps } = crearEntorno();
    const login = (cuerpo: unknown) => sim.manejar(new Request(`${BASE_ERP}/api/session/login`, { method: "POST", body: JSON.stringify(cuerpo) }));
    const ok = (await (await login({ email: ANA.email, password: "simulado" })).json()) as { data: { accessToken: string } };
    expect(await deps.validarToken(ok.data.accessToken)).toMatchObject({ erpUsuario: ANA.sub, erpTenant: ANA.tenantId });
    expect((await login({ nombreUsuario: "carla", password: "simulado" })).status).toBe(200);
    const mal = await login({ email: ANA.email, password: "no" });
    expect(mal.status).toBe(401);
    expect(((await mal.json()) as { data: unknown }).data).toBeNull();
  });

  it("URLs firmadas: el zip del Olmo trae el .dae del repo; firma alterada o vencida, 403", async () => {
    const { sim, avanzar } = crearEntorno();
    const cuerpo = sim.cuerpoEnvio(P_OLMO.uuid) as { modelo: { url: string } };
    const url = cuerpo.modelo.url;
    expect(url.startsWith(`${BASE_ERP}/blob/olmo.zip?exp=`)).toBe(true);
    expect(url).toContain("&sig=");
    const zip = new Uint8Array(await (await sim.manejar(new Request(url))).arrayBuffer());
    expect(Buffer.from(extraerDae(zip, { maxBytes: 20 * 1024 * 1024 }).bytes).equals(Buffer.from(DAE_OLMO))).toBe(true);
    expect((await sim.manejar(new Request(alterarFirma(url)))).status).toBe(403);
    avanzar(15 * 60 * 1000 + 1000);
    expect((await sim.manejar(new Request(url))).status).toBe(403);
  });

  it("«Enviar a UCP»: llama a POST /api/trabajos con el Bearer del usuario y devuelve la respuesta", async () => {
    const { sim } = crearEntorno();
    const enviar = (cuerpo: unknown) => sim.manejar(new Request(`${BASE_ERP}/simulado/enviar`, { method: "POST", body: JSON.stringify(cuerpo) }));
    const r = (await (await enviar({ usuario: ANA.sub, proyecto: P_OLMO.uuid })).json()) as { status: number; cuerpo: { estado: string } };
    expect(r.status).toBe(201);
    expect(r.cuerpo.estado).toBe("success");
    const malo = (await (await enviar({ usuario: ANA.sub, proyecto: P_OLMO.uuid, variante: "sha256-malo" })).json()) as { status: number };
    expect(malo.status).toBe(422);
  });

  /** El simulado con un «Enviar a UCP» que solo anota el cuerpo que habría mandado. */
  function simQueAnota() {
    const enviados: Record<string, unknown>[] = [];
    const sim = crearErpSimulado({
      daeOlmo: DAE_OLMO,
      svgsPlacas: SVGS_SINTETICOS,
      casoSintetico: CASO_SINTETICO,
      origenUcp: UCP,
      base: BASE_ERP,
      enviarAUcp: async (r) => {
        enviados.push((await r.json()) as Record<string, unknown>);
        return new Response(JSON.stringify({ trabajoUuid: "x", estado: "success" }), { status: 201 });
      },
    });
    const enviar = (cuerpo: unknown) => sim.manejar(new Request(`${BASE_ERP}/simulado/enviar`, { method: "POST", body: JSON.stringify(cuerpo) }));
    const bajar = async (a: { url: string }) => new Uint8Array(await (await sim.manejar(new Request(a.url))).arrayBuffer());
    return { sim, enviados, enviar, bajar };
  }
  type Archivo = { url: string; nombre: string; version: number; sha256: string };
  const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

  it("TR4-03 (R4-04, D-R4-9): «Enviar a UCP» manda el Olmo coherente, sin svgPlacas; las variantes de error tampoco", async () => {
    const { sim, enviados, enviar, bajar } = simQueAnota();
    for (const variante of [undefined, "sha256-malo"]) expect((await enviar({ usuario: ANA.sub, proyecto: P_OLMO.uuid, variante })).status).toBe(200);
    for (const e of enviados) expect(e).not.toHaveProperty("svgPlacas");
    expect(enviados[0]).toMatchObject({ proyecto: { uuid: P_OLMO.uuid }, modelo: { nombre: "olmo.zip" }, csv: { nombre: "piezas.csv" } });
    expect(new TextDecoder().decode(await bajar(enviados[0].csv as Archivo))).toContain("0001-01-M01-C21");
    expect(sim.cuerpoEnvio(P_OLMO.uuid)).not.toHaveProperty("svgPlacas");
  });

  it("TR4-03 (D-R4-9), dato sintético: «Enviar caso sintético de cortes» manda las placas sintéticas con sintetico-listado.csv y su modelo", async () => {
    const { sim, enviados, enviar, bajar } = simQueAnota();
    // El anfitrión manda el proyecto que se esté viendo: el caso sintético va siempre a su propio proyecto.
    expect((await enviar({ usuario: ANA.sub, proyecto: P_OLMO.uuid, variante: "caso-sintetico" })).status).toBe(200);
    const [envio] = enviados as { proyecto: { uuid: string; nombre: string }; modelo: Archivo; csv: Archivo; svgPlacas: Archivo }[];
    expect(envio.proyecto.uuid).toBe(P_SINTETICO.uuid);
    expect(envio.proyecto.nombre).toMatch(/sintético/i);

    expect(Object.keys(envio.svgPlacas).sort()).toEqual(["nombre", "sha256", "url", "version"]);
    expect(envio.svgPlacas.url.startsWith(`${BASE_ERP}/blob/diagrama-placas.zip?exp=`)).toBe(true);
    const zipPlacas = await bajar(envio.svgPlacas);
    expect(hash(zipPlacas)).toBe(envio.svgPlacas.sha256);
    const placas = leerZip(zipPlacas, { maxBytes: 1024 * 1024 });
    expect(placas.map((e) => e.nombre)).toEqual(SVGS_SINTETICOS.map((s) => s.nombre));
    expect(placas.every((e, i) => Buffer.from(e.datos).equals(Buffer.from(SVGS_SINTETICOS[i].datos)))).toBe(true);

    expect(envio.csv.nombre).toBe("sintetico-listado.csv");
    const csv = await bajar(envio.csv);
    expect(hash(csv)).toBe(envio.csv.sha256);
    expect(Buffer.from(csv).equals(Buffer.from(CASO_SINTETICO.csv))).toBe(true);

    expect(envio.modelo.nombre).toBe("sintetico-paneles.zip");
    const zipModelo = await bajar(envio.modelo);
    expect(hash(zipModelo)).toBe(envio.modelo.sha256);
    const dae = extraerDae(zipModelo, { maxBytes: 1024 * 1024 });
    expect(Buffer.from(dae.bytes).equals(Buffer.from(CASO_SINTETICO.dae))).toBe(true);

    // `conSvg` es lo mismo para las pruebas: placas, listado y modelo sintéticos, juntos.
    expect(sim.cuerpoEnvio(P_SINTETICO.uuid, { conSvg: true })).toMatchObject({ csv: { sha256: envio.csv.sha256 }, modelo: { sha256: envio.modelo.sha256 }, svgPlacas: { sha256: envio.svgPlacas.sha256 } });
    // Un usuario de otra carpintería no puede mandar el caso sintético (es de la carpintería de Ana).
    expect((await enviar({ usuario: CARLA.sub, proyecto: P_OTRA.uuid, variante: "caso-sintetico" })).status).toBe(400);
  });

  it("D-R4-9, dato sintético: UCP acepta el caso sintético y guarda sus placas", async () => {
    const { sim, deps } = crearEntorno();
    const r = (await (await sim.manejar(new Request(`${BASE_ERP}/simulado/enviar`, { method: "POST", body: JSON.stringify({ usuario: ANA.sub, proyecto: P_OLMO.uuid, variante: "caso-sintetico" }) }))).json()) as { status: number; cuerpo: { trabajoUuid: string } };
    expect(r.status).toBe(201);
    const tenant = (await deps.persistence.tenants.findErpTenant(ANA.tenantId))!;
    expect((await deps.persistence.jobs.get(tenant.id, r.cuerpo.trabajoUuid))?.message).toContain("5 tipos, 6 piezas");
    expect(await deps.persistence.jobs.getSvg(tenant.id, r.cuerpo.trabajoUuid)).toMatchObject({ estado: "guardado" });
  });

  it("D-R4-9: el anfitrión rotula el botón y el proyecto como caso sintético; «Enviar sin SVG» ya no está", async () => {
    const { sim } = crearEntorno();
    const html = await (await sim.manejar(new Request(`${BASE_ERP}/anfitrion?proyecto=${P_OLMO.uuid}`))).text();
    expect(html).toContain(">Enviar caso sintético de cortes</button>");
    expect(html).toContain('enviar("caso-sintetico")');
    expect(P_SINTETICO.codigo).toMatch(/SINT/);
    expect(P_SINTETICO.nombre).toMatch(/caso sintético/i);
    expect(html).toContain(`<option value="${P_SINTETICO.uuid}">`);
    expect(html).not.toContain("Enviar sin SVG");
    expect(html).not.toContain("sin-svg");
  });

  it("/anfitrion embebe /erp/proyectos/{uuid} del origen de UCP, manda erp:sesion y erp:token y no muestra tokens", async () => {
    const { sim } = crearEntorno();
    const html = await (await sim.manejar(new Request(`${BASE_ERP}/anfitrion?proyecto=${P_OLMO.uuid}`))).text();
    expect(html).toContain("ERP SIMULADO");
    expect(html).toContain(`const ORIGEN_UCP = ${JSON.stringify(UCP)}`);
    expect(html).toContain(`"/erp/proyectos/"`);
    for (const tipo of ["erp:sesion", "erp:token", "ucp:listo", "ucp:alto"]) expect(html).toContain(tipo);
    for (const boton of ["Enviar a UCP", "Mandar el token de otro usuario", "Reabrir con un tenant distinto", "Dejar de renovar"]) expect(html).toContain(boton);
    expect(html).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
    // Los usuarios que ofrece son los de la carpintería del proyecto.
    expect(html).toContain(ANA.sub);
    expect(html).not.toContain(`<option value="${CARLA.sub}"`);
  });
});
