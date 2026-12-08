// S2: la batería de contrato contra la implementación en memoria (corre siempre, sin base ni red).

import { createMemoryPersistence } from "@/persistence/memory";
import { persistenceContract } from "./contract";
import { cortesContract, erpContract } from "./contractErp";
import { almacenSvgContract, filesContract } from "./contractFiles";

persistenceContract("memoria", async (overrides) => createMemoryPersistence(overrides));
erpContract("memoria", async (overrides) => createMemoryPersistence(overrides));
filesContract("memoria", async (overrides) => createMemoryPersistence(overrides));
cortesContract("memoria", async (overrides) => createMemoryPersistence(overrides));
almacenSvgContract("memoria", async (overrides) => createMemoryPersistence(overrides));
