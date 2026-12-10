"use client";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): /erp/proyectos/{uuid}/cortes. Pide las placas del último envío
// (GET …/cortes), el estado de la placa elegida (GET …/cortes/{placaId}) y manda los checks (POST …/eventos).
//
// Pautas de taller: un check no se da por hecho hasta que la API responde; si no responde, se ve que no se guardó y
// se puede reintentar. `marcar` y `desmarcar` van sin `base`; `deshacer` y `reiniciar`, con la `seq` que se ve
// (D-R4-3). La pantalla nunca dice «vertical» ni «horizontal» (D-R4-1).
//
// Errores (§6.5 y decisiones del equipo del 10/12): un 409 trae el estado, que la pantalla toma y explica; un 503 o la
// red caída dejan «Reintentar»; un envío nuevo (404 `envio-nuevo`, o un GET de otro trabajo) se avisa y se ofrece
// «Recargar»; ningún código técnico queda a la vista. La pantalla se actualiza con cada respuesta, al volver a tener
// foco y con «Actualizar» (A-16), sin sondeo periódico.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  etiquetaPestana,
  mensajeDeCarga,
  queHacerConError,
  TEXTO_ORDEN_PROPUESTO,
  TEXTO_SIN_SVG,
  vistaDePlaca,
  type EstadoPlacaApi,
  type PlacaApi,
  type PlacaApiOk,
  type RespuestaCortes,
} from "@/lib/cortes/vista";
import { AvisoErp } from "../AvisoErp";
import { useMarcoErp } from "../MarcoErp";
import { ListaCortes, type FalloCorte } from "./ListaCortes";
import { MiniFicha } from "./MiniFicha";
import { PlacaDibujo } from "./PlacaDibujo";
import { RegistroCortes } from "./RegistroCortes";
import { mandarEvento, pedirCortes, pedirPlaca, pedirProyecto, type AccionCorte, type AccionPlaca } from "./pedidos";

/** A-14: el nombre visible se guarda en el navegador. */
export const CLAVE_NOMBRE = "ucp:cortes:nombre";
const NOMBRE_MAX = 60;
/** D-R4-9: el código del proyecto del caso sintético en el ERP simulado (ASUMIDO, §14). */
const CODIGO_SINTETICO = "SINTETICO";

type Carga =
  | { tipo: "cargando" }
  | { tipo: "listo"; proyecto: { codigo: string; nombre: string } | null; cortes: RespuestaCortes }
  | { tipo: "error"; mensaje: string };

/** Lo que reemplaza a toda la pantalla: no hay nada que hacer en ella hasta recargar o volver a abrir. */
type Bloqueo = { tipo: "envio-nuevo"; noSeGuardo: string | null } | { tipo: "sesion-vencida" };

/** Un aviso arriba de la placa. `carga`: de una actualización (se borra con la siguiente que salga bien). */
interface Aviso {
  origen: "carga" | "accion";
  texto: string;
  /** «Reintentar» vuelve a mandar esta acción. */
  reintentar?: AccionPlaca;
}

const esOk = (p: PlacaApi): p is PlacaApiOk => p.lectura === "ok";
const esEstado = (e: unknown): e is EstadoPlacaApi =>
  typeof e === "object" && e !== null && typeof (e as EstadoPlacaApi).seq === "number" && Array.isArray((e as EstadoPlacaApi).hechos);
const clave = (placaId: string, corteId: string) => `${placaId}|${corteId}`;

/** localStorage puede no estar disponible dentro del iframe (almacenamiento de terceros bloqueado). */
function leerNombre(): string {
  try {
    return localStorage.getItem(CLAVE_NOMBRE) ?? "";
  } catch {
    return "";
  }
}

function guardarNombre(nombre: string): void {
  try {
    localStorage.setItem(CLAVE_NOMBRE, nombre);
  } catch {
    // Sin almacenamiento: el nombre vale hasta que se cierre la pantalla.
  }
}

/** Solo los de una placa, por corteId: las claves son `placaId|corteId`. */
function dePlaca<T>(placaId: string, porClave: ReadonlyMap<string, T>): Map<string, T> {
  const prefijo = `${placaId}|`;
  return new Map([...porClave].filter(([k]) => k.startsWith(prefijo)).map(([k, v]) => [k.slice(prefijo.length), v]));
}

export function SeccionCortes({ proyectoUuid }: { proyectoUuid: string }) {
  const { tema } = useMarcoErp();
  const oscuro = tema === "oscuro";
  const [carga, setCarga] = useState<Carga>({ tipo: "cargando" });
  const [recarga, setRecarga] = useState(0);
  const [elegida, setElegida] = useState<string | null>(null);
  const [estados, setEstados] = useState<Record<string, EstadoPlacaApi>>({});
  // Pedidos en curso por `placaId|corteId`: el ref decide al instante (dos toques seguidos); el estado redibuja.
  const pendientesRef = useRef(new Set<string>());
  const [pendientes, setPendientes] = useState<ReadonlySet<string>>(new Set());
  const [fallos, setFallos] = useState<ReadonlyMap<string, FalloCorte>>(new Map());
  const [ocupada, setOcupada] = useState(false);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const [pieza, setPieza] = useState<number | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [bloqueo, setBloqueo] = useState<Bloqueo | null>(null);
  // El trabajo que muestra la pantalla: una respuesta de otro es un envío nuevo (TR4-58).
  const trabajoRef = useRef<string | null>(null);
  // La pantalla se arma solo en el navegador (MarcoErp espera la sesión): leer localStorage al iniciar no desfasa nada.
  const [nombre, setNombre] = useState(leerNombre);
  const fichaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const [p, c] = await Promise.all([pedirProyecto(proyectoUuid), pedirCortes(proyectoUuid)]);
      if (cancelado) return;
      const visto = trabajoRef.current;
      if (!c.ok) {
        if (c.status === 401) setBloqueo({ tipo: "sesion-vencida" });
        else if (visto === null) setCarga({ tipo: "error", mensaje: mensajeDeCarga(c) ?? "" });
        // Ya había algo a la vista: queda, con el aviso.
        else setAviso({ origen: "carga", texto: c.status === null ? "No se pudo actualizar: sin conexión." : "No se pudo actualizar: probá de nuevo." });
        return;
      }
      if (visto !== null && c.datos.trabajoUuid !== visto) {
        avisarEnvioNuevo(null);
        return;
      }
      trabajoRef.current = c.datos.trabajoUuid;
      setCarga({ tipo: "listo", proyecto: p.ok ? p.datos.proyecto : null, cortes: c.datos });
      setAviso((a) => (a?.origen === "carga" ? null : a));
    })();
    return () => {
      cancelado = true;
    };
  }, [proyectoUuid, recarga]);

  const cortes = carga.tipo === "listo" ? carga.cortes : null;
  const placas = useMemo(() => cortes?.placas ?? [], [cortes]);
  const actual = placas.find((p) => p.placaId === elegida) ?? placas.find(esOk) ?? placas[0] ?? null;
  const placaOk = actual && esOk(actual) ? actual : null;
  const idOk = placaOk?.placaId ?? null;

  /** Un estado nuevo de una placa; uno más viejo que el que ya se ve (una respuesta que llegó tarde) no lo pisa. */
  const guardarEstado = (e: EstadoPlacaApi) => {
    // Una respuesta del envío anterior que llega después de «Recargar» no entra en el nuevo.
    if (e.trabajoUuid !== trabajoRef.current) return;
    setEstados((previos) => {
      const visto = previos[e.placaId];
      return visto && visto.trabajoUuid === e.trabajoUuid && visto.seq > e.seq ? previos : { ...previos, [e.placaId]: e };
    });
  };

  useEffect(() => {
    if (idOk === null) return;
    let cancelado = false;
    (async () => {
      const r = await pedirPlaca(proyectoUuid, idOk);
      if (cancelado) return;
      if (r.ok) {
        if (trabajoRef.current !== null && r.datos.trabajoUuid !== trabajoRef.current) avisarEnvioNuevo(null);
        else guardarEstado(r.datos);
      } else if (r.status === 401) setBloqueo({ tipo: "sesion-vencida" });
      else setAviso({ origen: "carga", texto: r.status === null ? "No se pudo actualizar: sin conexión." : "No se pudo cargar la placa: probá de nuevo." });
    })();
    return () => {
      cancelado = true;
    };
  }, [proyectoUuid, idOk, recarga]);

  useEffect(() => {
    if (pieza !== null) fichaRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [pieza]);

  // A-16: al volver a la pestaña o a la ventana, se vuelve a pedir (sin sondeo periódico).
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== "hidden") setRecarga((n) => n + 1);
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, []);

  const estado = idOk ? (estados[idOk] ?? null) : null;
  const vista = useMemo(() => (placaOk ? vistaDePlaca(placaOk, (estado?.hechos ?? []).map((h) => h.corteId)) : null), [placaOk, estado]);

  const total = placas.filter(esOk).reduce(
    (t, p) => {
      const e = estados[p.placaId];
      const hechos = e ? vistaDePlaca(p, e.hechos.map((h) => h.corteId)).contador.hechos : p.cortesHechos;
      return { hechos: t.hechos + hechos, total: t.total + (p.cortes?.length ?? 0) };
    },
    { hechos: 0, total: 0 },
  );

  const actualizarPendientes = () => setPendientes(new Set(pendientesRef.current));

  /** TR4-58: llegó otro envío. No se repite nada en él: se avisa y se ofrece «Recargar». */
  function avisarEnvioNuevo(noSeGuardo: string | null) {
    setBloqueo((b) => (b?.tipo === "sesion-vencida" ? b : { tipo: "envio-nuevo", noSeGuardo: noSeGuardo ?? (b?.tipo === "envio-nuevo" ? b.noSeGuardo : null) }));
  }

  /** «Recargar»: descarta lo mostrado y pide el envío que esté vigente. */
  function recargar() {
    trabajoRef.current = null;
    pendientesRef.current.clear();
    actualizarPendientes();
    setEstados({});
    setFallos(new Map());
    setPieza(null);
    setElegida(null);
    setAviso(null);
    setConfirmarReinicio(false);
    setBloqueo(null);
    setCarga({ tipo: "cargando" });
    setRecarga((n) => n + 1);
  }

  async function enviarCorte(placa: PlacaApiOk, accion: AccionCorte, corteId: string) {
    if (!cortes) return;
    const k = clave(placa.placaId, corteId);
    // Con un pedido en curso para ese corte, otro toque se ignora (§6.5).
    if (pendientesRef.current.has(k)) return;
    pendientesRef.current.add(k);
    actualizarPendientes();
    setFallos((m) => {
      const sin = new Map(m);
      sin.delete(k);
      return sin;
    });
    const r = await mandarEvento(proyectoUuid, placa.placaId, { accion, corteId, trabajoUuid: cortes.trabajoUuid, nombre });
    pendientesRef.current.delete(k);
    actualizarPendientes();
    if (r.ok) {
      guardarEstado(r.datos);
      return;
    }
    const q = queHacerConError(r);
    if (q.tipo === "reintentar") setFallos((m) => new Map(m).set(k, { accion, texto: q.texto }));
    else if (q.tipo === "envio-nuevo") avisarEnvioNuevo(accion === "marcar" ? "El corte que marcaste no se guardó." : "El corte que desmarcaste no se guardó.");
    else if (q.tipo === "sesion-vencida") setBloqueo({ tipo: "sesion-vencida" });
    else setAviso({ origen: "accion", texto: q.texto });
  }

  async function accionDePlaca(placa: PlacaApiOk, accion: AccionPlaca) {
    if (!cortes || !estado) return;
    setAviso(null);
    setOcupada(true);
    const r = await mandarEvento(proyectoUuid, placa.placaId, { accion, base: estado.seq, trabajoUuid: cortes.trabajoUuid, nombre });
    setOcupada(false);
    if (r.ok) {
      guardarEstado(r.datos);
      return;
    }
    const q = queHacerConError(r);
    if (q.tipo === "conflicto") {
      // D-R4-3: el 409 trae el estado actual; se toma tal cual.
      if (esEstado(r.cuerpo?.estado)) guardarEstado(r.cuerpo.estado);
      setAviso({ origen: "accion", texto: q.texto });
    } else if (q.tipo === "reintentar") setAviso({ origen: "accion", texto: `No se guardó: ${q.texto}.`, reintentar: accion });
    else if (q.tipo === "envio-nuevo") avisarEnvioNuevo(accion === "deshacer" ? "«Deshacer» no se guardó." : "«Reiniciar» no se guardó.");
    else if (q.tipo === "sesion-vencida") setBloqueo({ tipo: "sesion-vencida" });
    else setAviso({ origen: "accion", texto: q.texto });
  }

  const alCambiarNombre = (valor: string) => {
    const corto = [...valor].slice(0, NOMBRE_MAX).join("");
    setNombre(corto);
    guardarNombre(corto);
  };

  const actualizar = () => setRecarga((n) => n + 1);
  const botonActualizar = (
    <button type="button" onClick={actualizar} className={`min-h-11 rounded px-4 ring-1 ${oscuro ? "ring-slate-500" : "ring-slate-300"}`}>
      Actualizar
    </button>
  );

  if (bloqueo?.tipo === "sesion-vencida") return <AvisoErp titulo="La sesión venció" texto="Volvé a abrir desde el ERP." />;
  if (bloqueo?.tipo === "envio-nuevo") {
    return (
      <AvisoErp
        titulo="Llegó una versión nueva del proyecto desde el ERP"
        texto={`${bloqueo.noSeGuardo ? `${bloqueo.noSeGuardo} ` : ""}Recargá para ver los cortes del envío nuevo.`}
      >
        <button type="button" onClick={recargar} className="mt-4 min-h-11 rounded bg-orange-500 px-4 font-medium text-white hover:bg-orange-600">
          Recargar
        </button>
      </AvisoErp>
    );
  }
  if (carga.tipo === "cargando") return <AvisoErp titulo="Cargando los cortes…" />;
  if (carga.tipo === "error" || !cortes) {
    return (
      <AvisoErp titulo="No se pudieron cargar los cortes" texto={carga.tipo === "error" ? carga.mensaje : undefined}>
        <div className="mt-4">{botonActualizar}</div>
      </AvisoErp>
    );
  }

  const volver = `/erp/proyectos/${encodeURIComponent(proyectoUuid)}`;
  const { proyecto } = carga;
  const tarjeta = oscuro ? "bg-slate-800 sm:ring-slate-700" : "bg-white sm:ring-slate-200";
  const piezaElegida = placaOk && pieza !== null ? (placaOk.piezas.find((p) => p.indice === pieza) ?? null) : null;
  const hayHechos = (estado?.hechos.length ?? 0) > 0;
  const pendientesDeLaPlaca = new Set(actual ? dePlaca(actual.placaId, new Map([...pendientes].map((k) => [k, true]))).keys() : []);

  return (
    <main className="mx-auto w-full max-w-7xl p-4 text-sm sm:p-6">
      <Link href={volver} className="inline-flex min-h-11 items-center text-xs underline opacity-70 hover:opacity-100">
        ← Volver al proyecto
      </Link>
      <header>
        {proyecto && (
          <p className="text-xs opacity-60">
            Proyecto {proyecto.codigo} · {proyecto.nombre}
          </p>
        )}
        {proyecto?.codigo === CODIGO_SINTETICO && (
          <p data-sintetico className="mt-1 inline-block rounded bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">
            Caso sintético — no es dato real
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4">
          <h1 className="text-2xl font-semibold">Cortes</h1>
          <p data-total className="text-base font-semibold">
            {total.hechos} de {total.total} cortes en el envío
          </p>
        </div>
      </header>
      <p className={`mt-2 rounded px-3 py-2 text-xs ring-1 ${oscuro ? "bg-slate-800 ring-slate-600" : "bg-amber-50 text-amber-950 ring-amber-200"}`}>{TEXTO_ORDEN_PROPUESTO}</p>
      {aviso && (
        <div data-aviso role="alert" className={`mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded px-3 py-2 font-semibold ring-2 ${oscuro ? "ring-red-400" : "text-red-800 ring-red-300"}`}>
          <span>{aviso.texto}</span>
          {aviso.reintentar && placaOk && (
            <button
              type="button"
              onClick={() => void accionDePlaca(placaOk, aviso.reintentar!)}
              className={`min-h-11 min-w-11 rounded px-4 ring-2 ${oscuro ? "ring-red-300" : "ring-red-600"}`}
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {cortes.svg.estado !== "guardado" && (
        <section data-sin-svg className={`mt-4 rounded-xl px-4 py-4 ring-1 ${oscuro ? "bg-slate-800 ring-slate-700" : "bg-white ring-slate-200"}`}>
          <p className="text-base font-medium">{cortes.svg.estado === "error" ? cortes.svg.mensaje : TEXTO_SIN_SVG}</p>
          <div className="mt-3">{botonActualizar}</div>
        </section>
      )}

      {placas.length > 0 && (
        <nav role="tablist" aria-label="Placas del envío" className="-mx-4 mt-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {placas.map((p) => {
            const sel = p.placaId === actual?.placaId;
            return (
              <button
                key={p.placaId}
                type="button"
                role="tab"
                aria-selected={sel}
                onClick={() => {
                  setElegida(p.placaId);
                  setPieza(null);
                  setConfirmarReinicio(false);
                }}
                className={`min-h-11 shrink-0 whitespace-nowrap border-b-4 px-3 font-medium ${sel ? "border-orange-500" : "border-transparent opacity-70 hover:opacity-100"}`}
              >
                {etiquetaPestana(p)}
              </button>
            );
          })}
        </nav>
      )}

      {actual && (
        <section data-placa className={`-mx-4 px-4 py-4 sm:mx-0 sm:rounded-xl sm:px-5 sm:ring-1 ${tarjeta}`}>
          {actual.lectura !== "ok" ? (
            <p className="font-medium">{actual.mensaje}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs opacity-60">
                    Placa {actual.posicion} · {actual.nombre}
                  </p>
                  <p className="text-2xl font-semibold">
                    {vista?.contador.hechos ?? 0} de {vista?.contador.total ?? 0} cortes
                  </p>
                </div>
                <label className="flex flex-col text-xs font-medium">
                  ¿Quién corta?
                  <input
                    id="quien-corta"
                    type="text"
                    maxLength={NOMBRE_MAX}
                    value={nombre}
                    onChange={(e) => alCambiarNombre(e.target.value)}
                    placeholder="Tu nombre (opcional)"
                    autoComplete="name"
                    className={`mt-1 min-h-11 w-56 rounded px-3 text-base ring-1 ${oscuro ? "bg-slate-900 ring-slate-600" : "bg-white ring-slate-300"}`}
                  />
                </label>
              </div>
              {actual.avisos.length > 0 && (
                <ul className={`mt-3 list-disc rounded px-6 py-2 text-xs ring-1 ${oscuro ? "ring-slate-600" : "bg-amber-50 text-amber-950 ring-amber-200"}`}>
                  {actual.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
              {estado && vista ? (
                <>
                  <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
                    <div data-dibujo className="-mx-4 sm:mx-0">
                      <PlacaDibujo
                        placa={actual}
                        vista={vista}
                        pendientes={pendientesDeLaPlaca}
                        piezaElegida={pieza}
                        onCorte={(id) => void enviarCorte(actual, vista.hechos.has(id) ? "desmarcar" : "marcar", id)}
                        onPieza={setPieza}
                      />
                    </div>
                    <div data-lista className="flex flex-col gap-3">
                      {piezaElegida && (
                        <div ref={fichaRef}>
                          <MiniFicha proyectoUuid={proyectoUuid} placa={actual} pieza={piezaElegida} vista={vista} oscuro={oscuro} onCerrar={() => setPieza(null)} />
                        </div>
                      )}
                      <ListaCortes
                        placa={actual}
                        vista={vista}
                        estado={estado}
                        pendientes={pendientesDeLaPlaca}
                        fallos={dePlaca(actual.placaId, fallos)}
                        oscuro={oscuro}
                        onAlternar={(id) => void enviarCorte(actual, vista.hechos.has(id) ? "desmarcar" : "marcar", id)}
                        onReintentar={(id) => {
                          const fallo = fallos.get(clave(actual.placaId, id));
                          if (fallo) void enviarCorte(actual, fallo.accion, id);
                        }}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={!hayHechos || ocupada}
                          onClick={() => void accionDePlaca(actual, "deshacer")}
                          className="min-h-11 rounded bg-orange-500 px-4 font-medium text-white hover:bg-orange-600 disabled:opacity-40"
                        >
                          Deshacer
                        </button>
                        <button
                          type="button"
                          disabled={!hayHechos || ocupada}
                          onClick={() => setConfirmarReinicio(true)}
                          className={`min-h-11 rounded border-2 px-4 font-medium disabled:opacity-40 ${oscuro ? "border-slate-500" : "border-slate-400"}`}
                        >
                          Reiniciar
                        </button>
                        {botonActualizar}
                      </div>
                      {confirmarReinicio && (
                        <div role="alertdialog" aria-label="Confirmar reinicio" className="rounded-lg p-3 ring-2 ring-orange-500">
                          <p className="font-semibold">¿Reiniciar la placa? Todos los cortes quedan sin hacer.</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmarReinicio(false);
                                void accionDePlaca(actual, "reiniciar");
                              }}
                              className="min-h-11 rounded bg-orange-500 px-4 font-medium text-white hover:bg-orange-600"
                            >
                              Sí, reiniciar
                            </button>
                            <button type="button" onClick={() => setConfirmarReinicio(false)} className={`min-h-11 rounded px-4 ring-1 ${oscuro ? "ring-slate-500" : "ring-slate-300"}`}>
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  <RegistroCortes registro={estado.registro} orden={actual.orden} />
                </>
              ) : (
                <p className="mt-3 opacity-70">Cargando la placa…</p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}
