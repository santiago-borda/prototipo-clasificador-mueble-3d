import { getCortes } from "@/server/integracion/cortes";
import { conDeps } from "@/server/integracion/deps";

// R4 §5.6: las placas del diagrama del último trabajo `success` del proyecto, con sus piezas, cortes y orden propuesto.
export async function GET(request: Request, { params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  return conDeps((deps) => getCortes(request, deps, uuid));
}
