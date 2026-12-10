// Pull the four NOAA stations we use out of @neaps/tide-database (public-domain NOAA constants).
import { stations } from '@neaps/tide-database';
import { writeFileSync } from 'node:fs';
const want = { '9414131': 'pillarPoint', '9414290': 'sanFrancisco', '9415020': 'pointReyes', '9413450': 'monterey' };
const out = {};
for (const [id, key] of Object.entries(want)) {
  const s = stations.find((x) => x.id === `noaa/${id}`);
  out[key] = { id, name: s.name, lat: s.latitude, lon: s.longitude, mslAboveMllwM: s.datums.MSL - s.datums.MLLW, constituents: s.harmonic_constituents };
}
writeFileSync('data/stations.json', JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.constituents.length} ${v.mslAboveMllwM.toFixed(3)}`).join('\n'));
