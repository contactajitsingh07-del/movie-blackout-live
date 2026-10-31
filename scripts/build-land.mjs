#!/usr/bin/env node
// Generates src/deck/data/land.json: coastline-only land outlines (no political
// borders) as SVG paths in an equirectangular frame, x = (lon+180)*10,
// y = (90-lat)*10 (3600 × 1800). The world view uses the 110m data; the India
// view uses 50m data for the polygons near the subcontinent.
// Data: Natural Earth via world-atlas (public domain).  Run: node scripts/build-land.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const load = (f) => JSON.parse(readFileSync(require.resolve(`world-atlas/${f}`), 'utf8'));

const X = (lon) => (lon + 180) * 10;
const Y = (lat) => (90 - lat) * 10;

function polygons(geo) {
  const out = [];
  for (const f of geo.features) {
    const g = f.geometry;
    if (g.type === 'Polygon') out.push(g.coordinates);
    else if (g.type === 'MultiPolygon') out.push(...g.coordinates);
  }
  return out;
}

function ringPath(ring, digits) {
  const pts = [];
  let prev = '';
  for (const [lon, lat] of ring) {
    const p = `${X(lon).toFixed(digits)},${Y(lat).toFixed(digits)}`;
    if (p !== prev) pts.push(p);
    prev = p;
  }
  return pts.length > 2 ? `M${pts.join('L')}Z` : '';
}

function path(polys, digits, keep = () => true) {
  return polys.filter(keep).map((poly) => poly.map((r) => ringPath(r, digits)).join('')).join('');
}

const world = polygons(feature(load('land-110m.json'), load('land-110m.json').objects.land));
const fine = polygons(feature(load('land-50m.json'), load('land-50m.json').objects.land));

// India view: lon 60–100, lat 3–40.
const IN = { w: 60, e: 100, s: 3, n: 40 };
const touchesIndia = (poly) =>
  poly[0].some(([lon, lat]) => lon >= IN.w - 5 && lon <= IN.e + 5 && lat >= IN.s - 5 && lat <= IN.n + 5);

const out = {
  frame: { width: 3600, height: 1800 },
  world: path(world, 0),
  india: path(fine, 1, touchesIndia),
  indiaBox: { x: X(IN.w), y: Y(IN.n), width: (IN.e - IN.w) * 10, height: (IN.n - IN.s) * 10 },
  attribution: 'Land outlines: Natural Earth (public domain)',
};
writeFileSync(new URL('../src/deck/data/land.json', import.meta.url), JSON.stringify(out));
console.log('world', out.world.length, 'india', out.india.length);
