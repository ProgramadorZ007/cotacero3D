// Boletines derivados de los niveles estimados por tramo. TypeScript puro y determinista.
import type { EdgeId, FloodLevel } from "../../engine/index";
import type { Bulletin } from "../simulated/types";
import type { EngineContext } from "./types";

export const MAX_BULLETINS = 12;
const HOUR_MS = 3_600_000;

const MESSAGE_LEVEL_3 = "Vía bloqueada por anegamiento estimado. Use rutas alternas.";
const MESSAGE_LEVEL_2 = "Anegamiento moderado estimado. Circule con precaución.";

function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface RoadGroup {
  name: string;
  level: FloodLevel;
  edgeId: EdgeId;
}

/**
 * Un boletín por nombre de vía con algún tramo en Nivel 2 o 3. `issuedAt` se
 * deriva de `baseMs` y la hora; no se usa el reloj del sistema.
 */
export function buildBulletins(
  ctx: EngineContext,
  edgeLevels: ReadonlyMap<EdgeId, FloodLevel>,
  hour: number,
  baseMs: number,
): Bulletin[] {
  const edges = [...ctx.network.edges].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const groups = new Map<string, RoadGroup>();
  for (const edge of edges) {
    const name = edge.name?.trim();
    if (!name) continue;
    const level = edgeLevels.get(edge.id);
    if (level === undefined || level < 2) continue;
    const current = groups.get(name);
    // Los tramos van ordenados por id: el primero de cada nivel se conserva.
    if (current === undefined || level > current.level) {
      groups.set(name, { name, level, edgeId: edge.id });
    }
  }

  const issuedAt = new Date(baseMs + hour * HOUR_MS).toISOString();
  const ordered = [...groups.values()].sort(
    (a, b) => b.level - a.level || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );

  const usedIds = new Set<string>();
  return ordered.slice(0, MAX_BULLETINS).map((group) => {
    const base = `bol-${slug(group.name)}`;
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
    usedIds.add(id);
    return {
      id,
      level: group.level,
      roadName: group.name,
      edgeId: group.edgeId,
      message: group.level === 3 ? MESSAGE_LEVEL_3 : MESSAGE_LEVEL_2,
      issuedAt,
    };
  });
}
