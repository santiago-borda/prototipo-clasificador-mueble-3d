import { getPlaca } from "@/server/integracion/cortes";
import { conDeps } from "@/server/integracion/deps";

// R4 §5.6: qué cortes de una placa están hechos y el registro de quién los marcó.
export async function GET(request: Request, { params }: { params: Promise<{ uuid: string; placaId: string }> }) {
  const { uuid, placaId } = await params;
  return conDeps((deps) => getPlaca(request, deps, uuid, placaId));
}
