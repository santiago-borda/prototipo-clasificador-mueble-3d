import { postEvento } from "@/server/integracion/cortes";
import { conDeps } from "@/server/integracion/deps";

// R4 §5.6: marcar, desmarcar, deshacer y reiniciar los cortes de una placa.
export async function POST(request: Request, { params }: { params: Promise<{ uuid: string; placaId: string }> }) {
  const { uuid, placaId } = await params;
  return conDeps((deps) => postEvento(request, deps, uuid, placaId));
}
