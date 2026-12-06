// Проецирует слои подложки в пиксели Web Mercator для масштаба z.
// node project.mjs <z> > layers_z.json      (нужны пакеты d3-geo)
import * as d3 from 'd3-geo';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src');
const R = f => JSON.parse(fs.readFileSync(path.join(DIR, f)));
const fix = fc => { for (const f of fc.features || []) { const g = f.geometry; if (!g) continue;
  if ((g.type === 'Polygon' || g.type === 'MultiPolygon') && d3.geoArea(f) > 2 * Math.PI) {
    const rev = r => r.reverse(); if (g.type === 'Polygon') g.coordinates.forEach(rev); else g.coordinates.forEach(p => p.forEach(rev)); } }
  return fc; };
const z = +process.argv[2];
const BOX = { lon0: -2, lon1: 50, lat0: 38, lat1: 63 };   // с запасом: на высоком экране телефона видно шире maxBounds
const N = 256 * 2 ** z;
const tx = lon => (lon + 180) / 360 * N;
const ty = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * N; };
const X0 = Math.floor(tx(BOX.lon0) / 256) * 256, Y0 = Math.floor(ty(BOX.lat1) / 256) * 256;
const X1 = (Math.floor(tx(BOX.lon1) / 256) + 1) * 256, Y1 = (Math.floor(ty(BOX.lat0) / 256) + 1) * 256;
const W = X1 - X0, H = Y1 - Y0, M = 64;
const proj = d3.geoMercator().scale(N / (2 * Math.PI)).translate([N / 2 - X0, N / 2 - Y0]).clipExtent([[-M, -M], [W + M, H + M]]);
const p = d3.geoPath(proj);
const L = {};
for (const k of ['land', 'lakes', 'lakeseu', 'rivers', 'riverseu', 'roads', 'rail', 'urban', 'borders-1945', 'zones-1945', 'forest', 'relief'])
  L[k] = fix(R(k + '.geojson'));
const byKey = (fc, key, keep = () => true) => { const o = {}; for (const f of fc.features) { const k = f.properties?.[key] ?? 0; if (!keep(+k)) continue; (o[k] = o[k] || []).push(f); }
  return Object.fromEntries(Object.entries(o).map(([k, fs]) => [k, p({ type: 'FeatureCollection', features: fs }) || ''])); };
// что показывать на каком масштабе
const riverMax = { 4: 4, 5: 6, 6: 8, 7: 10, 8: 12, 9: 12 }[z];

const projPolys = (pr, feature) => { const out = []; let rings = [], ring = null;
  const sink = { polygonStart() { rings = []; }, polygonEnd() { if (rings.length) out.push(rings); },
    lineStart() { ring = []; }, lineEnd() { if (ring && ring.length > 2) rings.push(ring.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10])); },
    point(x, y) { ring.push([x, y]); }, sphere() {} };
  d3.geoStream(feature, pr.stream(sink)); return out; };
const AREAS = fix(R('areas-1945.geojson')).features.map(f => ({ name: f.properties.name_ru, kind: f.properties.kind, polys: projPolys(proj, f) }));
const out = {
  z, W, H, X0, Y0, areas: AREAS,
  land: p(L.land) || '', lakes: p(L.lakes) || '', lakeseu: z >= 6 ? p(L.lakeseu) || '' : '',
  rivers: byKey(L.rivers, 'scalerank', r => r <= riverMax), riverseu: z >= 6 ? byKey(L.riverseu, 'scalerank', r => r <= riverMax) : {},
  roads: z >= 6 ? byKey(L.roads, 'scalerank', r => r <= 3 + (z - 6)) : {}, rail: z >= 5 ? p(L.rail) || '' : '',
  urban: z >= 5 ? p(L.urban) || '' : '', states: p(L['borders-1945']) || '', zones: p(L['zones-1945']) || '',
  forest: p(L.forest) || '', relief: byKey(L.relief, 'lev'),
  grat: p(d3.geoGraticule().step(z >= 7 ? [1, 1] : [2, 2]).extent([[-10, 30], [60, 70]])()) || '',
  labels: R('labels.geojson').features.map(f => ({ ...f.properties, xy: proj(f.geometry.coordinates).map(v => Math.round(v * 10) / 10) }))
};
process.stdout.write(JSON.stringify(out));
