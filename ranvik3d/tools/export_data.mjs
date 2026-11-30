// Dump the game data (dialogue, people, guards, journal, places, layout) to JSON for import into another engine.
// Run from ranvik3d/: node tools/export_data.mjs
import fs from 'fs';
const C = await import('../src/game/content.js');
const L = await import('../src/world/layout.js');
const out = (n, v) => fs.writeFileSync(`export/${n}.json`, JSON.stringify(v, null, 1));
for (const k of ['BACKGROUNDS', 'JOURNAL', 'NPCS', 'EXTRAS', 'GUARDS', 'PLACES', 'TIPS', 'GATE_STOP', 'GUARD_BARKS']) if (C[k] !== undefined) out(k.toLowerCase(), C[k]);
const gates = L.GATES.map(({ id, name, a, x, z }) => ({ id, name, a, x, z }));
out('layout', { units: 'metres; x = east, z = south (north is -z); rot 0 = door faces +z', CITY: L.CITY, WALL_PTS: L.WALL_PTS, GATES: gates, STREETS: L.STREETS, PLAZAS: L.PLAZAS, LANDMARKS: L.LANDMARKS, NAMED_HOUSES: L.NAMED_HOUSES, ROADS: L.ROADS, RIVER: L.RIVER, BRIDGE: L.BRIDGE, FORTRESS: L.FORTRESS, STABLES: L.STABLES, SUBURB: L.SUBURB, PLAYER_START: L.PLAYER_START });
console.log(fs.readdirSync('export').join(' '));
