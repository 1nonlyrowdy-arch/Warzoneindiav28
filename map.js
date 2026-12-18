// Map selector. Several battle royale maps live side by side; every match remembers which one it uses.
//   shared/map_himgiri.js -> "Himgiri"    (mountains, a river, 5 towns)
//   shared/map_island.js  -> "Neel Dweep" (original Indian island: fort, temple, bazaar, rail station, port, lighthouse)
//
// The rest of the game imports heightAt / groundY / getWorld ... from HERE. They answer for the ACTIVE map.
// The server calls setMap(room.mapId) every time it enters a room (rooms never overlap: Node is single threaded),
// the client calls setMap(info.bmap) once when a match starts. To add a map: create map_xxx.js with the same exports
// as map_island.js, import it below and add it to IMPLS + MAPS.
import * as himgiri from './map_himgiri.js';
import * as island from './map_island.js';

export const DEFAULT_MAP = 'himgiri';
export const MAPS = Object.freeze([
  Object.freeze({ id: 'himgiri', name: 'Himgiri', desc: 'Mountains, a river and 5 towns' }),
  Object.freeze({ id: 'island', name: 'Neel Dweep', desc: 'Indian island: fort, temple, rail station, port' }),
]);
const IMPLS = { himgiri, island };

export const isMapId = (id) => typeof id === 'string' && Object.hasOwn(IMPLS, id);
export const mapName = (id) => (MAPS.find((m) => m.id === id) ?? MAPS[0]).name;

// constants that are identical on every map
export const MAP_HALF = himgiri.MAP_HALF;
export const WATER_Y = himgiri.WATER_Y;
export const BRIDGE_Y = himgiri.BRIDGE_Y;

// values that change with the map (live bindings: importers see the update)
export let TOWNS = IMPLS[DEFAULT_MAP].TOWNS;
export let ZONE_CENTER_LIMIT = IMPLS[DEFAULT_MAP].ZONE_CENTER_LIMIT;
let cur = IMPLS[DEFAULT_MAP];
let curId = DEFAULT_MAP;

export function setMap(id) {
  const key = isMapId(id) ? id : DEFAULT_MAP;
  curId = key;
  cur = IMPLS[key];
  TOWNS = cur.TOWNS;
  ZONE_CENTER_LIMIT = cur.ZONE_CENTER_LIMIT;
}
export const currentMapId = () => curId;

export const heightAt = (x, z) => cur.heightAt(x, z);
export const riverX = (z) => cur.riverX(z);
export const getWorld = () => cur.getWorld();
export const collidersNear = (x, z, r) => cur.collidersNear(x, z, r);
export const onBridge = (x, z) => cur.onBridge(x, z);
export const groundY = (x, z, y) => cur.groundY(x, z, y);
export const inWater = (x, z, y) => cur.inWater(x, z, y);
export const raycastWorld = (ox, oy, oz, dx, dy, dz, maxT) => cur.raycastWorld(ox, oy, oz, dx, dy, dz, maxT);
export const hasLineOfSight = (ax, ay, az, bx, by, bz) => cur.hasLineOfSight(ax, ay, az, bx, by, bz);
export const clampToMap = (v) => cur.clampToMap(v);
