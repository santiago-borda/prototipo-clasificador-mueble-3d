// R4-F: los pedidos de la pantalla de cortes a la API del §5.6 (docs/spec-r4-seccion-de-cortes.md). Solo transporte:
// qué hacer con cada respuesta lo decide SeccionCortes. La cookie de sesión viaja sola (Path=/api/erp, V3).

import type { EstadoPlacaApi, RespuestaCortes } from "@/lib/cortes/vista";

export type AccionCorte = "marcar" | "desmarcar";
export type AccionPlaca = "deshacer" | "reiniciar";

/** `status: null`: no hubo respuesta (sin conexión). `error` y `cuerpo`: lo que mandó la API, si mandó JSON. */
export type Respuesta<T> = { ok: true; datos: T } | { ok: false; status: number | null; error: string | null; cuerpo: Record<string, unknown> | null };

async function pedir<T>(url: string, init?: RequestInit): Promise<Respuesta<T>> {
  const r = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init }).catch(() => null);
  if (!r) return { ok: false, status: null, error: null, cuerpo: null };
  const cuerpo = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok || cuerpo === null) return { ok: false, status: r.status, error: typeof cuerpo?.error === "string" ? cuerpo.error : null, cuerpo };
  return { ok: true, datos: cuerpo as T };
}

const base = (proyectoUuid: string) => `/api/erp/proyectos/${encodeURIComponent(proyectoUuid)}`;

export interface ProyectoCabecera {
  proyecto: { codigo: string; nombre: string };
}

export const pedirProyecto = (proyectoUuid: string) => pedir<ProyectoCabecera>(base(proyectoUuid));

export const pedirCortes = (proyectoUuid: string) => pedir<RespuestaCortes>(`${base(proyectoUuid)}/cortes`);

export const pedirPlaca = (proyectoUuid: string, placaId: string) => pedir<EstadoPlacaApi>(`${base(proyectoUuid)}/cortes/${encodeURIComponent(placaId)}`);

/** El cuerpo del POST según la tabla del §5.6: `base` solo en `deshacer` y `reiniciar` (D-R4-3); sin nombre, no va. */
export function mandarEvento(
  proyectoUuid: string,
  placaId: string,
  evento: { trabajoUuid: string; nombre: string } & ({ accion: AccionCorte; corteId: string } | { accion: AccionPlaca; base: number }),
): Promise<Respuesta<EstadoPlacaApi>> {
  const { nombre, ...resto } = evento;
  const limpio = nombre.trim();
  const cuerpo = limpio === "" ? resto : { ...resto, nombre: limpio };
  return pedir<EstadoPlacaApi>(`${base(proyectoUuid)}/cortes/${encodeURIComponent(placaId)}/eventos`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}
