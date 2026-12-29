// 地図の下絵 data/land.json を作り直すときだけ使う。
//   npm i d3-geo@3.1.2 topojson-client@3 world-atlas@2  を入れたフォルダで
//   node <このファイル> <出力先 land.json>
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const req = createRequire(process.cwd() + '/');
const { geoEqualEarth, geoPath } = await import(pathToFileURL(process.cwd() + '/node_modules/d3-geo/dist/d3-geo.mjs'));
const topo = req('topojson-client');
const world = req('world-atlas/countries-110m.json');
// 太平洋を中央に置く。js/geo.js の project() と同じ設定にすること。
const p = geoPath(geoEqualEarth().rotate([-150, 0]).scale(170).translate([500, 250]));
const round = s => s.replace(/\d+\.\d+/g, n => (+n).toFixed(1));
const land = { ...world.objects.countries, geometries: world.objects.countries.geometries.filter(g => g.id !== '010') };
writeFileSync(process.argv[2], JSON.stringify({
  credit: 'Natural Earth (world-atlas 2.0.2, 1:110m)',
  land: round(p(topo.merge(world, land.geometries))),
  borders: round(p(topo.mesh(world, land, (a, b) => a !== b))),
}));
