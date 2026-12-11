import { describe, expect, it } from 'vitest';
import {
  buildOverpassQuery,
  heightFromTags,
  parseOverpass,
  speedFromTags,
} from './overpass';

const pts = (coords: [number, number][]) => coords.map(([lon, lat]) => ({ lat, lon }));

describe('overpass', () => {
  it('la consulta contiene el bbox y las clases de vía', () => {
    const q = buildOverpassQuery({ west: -79.9, south: -6.8, east: -79.8, north: -6.7 });
    expect(q).toContain('(-6.8,-79.9,-6.7,-79.8)');
    expect(q).toContain('residential');
    expect(q).toContain('primary');
    expect(q).toContain('out geom;');
    expect(q.startsWith('[out:json][timeout:60];')).toBe(true);
  });

  it('speedFromTags interpreta maxspeed, mph y usa la tabla por clase', () => {
    expect(speedFromTags({ maxspeed: '60' })).toBe(60);
    expect(speedFromTags({ maxspeed: '50 km/h' })).toBe(50);
    expect(speedFromTags({ maxspeed: '30 mph' })).toBeCloseTo(48.28, 1);
    expect(speedFromTags({ highway: 'primary', maxspeed: 'signals' })).toBe(50);
    expect(speedFromTags({ highway: 'track' })).toBe(30);
  });

  it('heightFromTags prioriza height, luego niveles × 3', () => {
    expect(heightFromTags({ height: '12', 'building:levels': '2' }).heightM).toBe(12);
    expect(heightFromTags({ 'building:levels': '4' })).toEqual({ levels: 4, heightM: 12 });
    expect(heightFromTags({})).toEqual({});
  });

  it('clasifica elementos, lee oneway/rotonda/-1 e ignora relaciones', () => {
    const r = parseOverpass({
      elements: [
        { type: 'way', id: 1, tags: { highway: 'residential', oneway: 'yes' }, geometry: pts([[-79.85, -6.77], [-79.84, -6.77]]) },
        { type: 'way', id: 2, tags: { highway: 'primary', oneway: '-1' }, geometry: pts([[-79.85, -6.76], [-79.84, -6.76]]) },
        { type: 'way', id: 3, tags: { highway: 'tertiary', junction: 'roundabout' }, geometry: pts([[-79.85, -6.75], [-79.84, -6.75]]) },
        { type: 'way', id: 4, tags: { building: 'yes', 'building:levels': '2' }, geometry: pts([[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]]) },
        { type: 'node', id: 5, lat: -6.77, lon: -79.84, tags: { amenity: 'hospital', name: 'H' } },
        { type: 'relation', id: 6, tags: { building: 'yes' } },
        { type: 'way', id: 7, tags: { highway: 'footway' }, geometry: pts([[0, 0], [1, 1]]) },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.segments.map((s) => s.id)).toEqual(['w1', 'w2', 'w3']);
    expect(r.value.segments[0].oneway).toBe(true);
    expect(r.value.segments[1].coordinates[0]).toEqual([-79.84, -6.76]);
    expect(r.value.segments[2].oneway).toBe(true);
    expect(r.value.buildings).toHaveLength(1);
    expect(r.value.buildings[0].heightM).toBe(6);
    expect(r.value.buildings[0].centroid).toEqual([1, 1]);
    expect(r.value.healthFacilities).toEqual([
      { id: 'n5', name: 'H', position: [-79.84, -6.77], kind: 'hospital' },
    ]);
  });

  it('devuelve OVERPASS_PARSE ante cuerpo no interpretable', () => {
    const r = parseOverpass({ foo: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('OVERPASS_PARSE');
  });
  it('incluye data.remark en el error cuando falta elements', () => {
    const r = parseOverpass({ remark: 'runtime error: Query timed out' });
    expect(r.ok).toBe(false);
    if (!r.ok && r.error.kind === 'OVERPASS_PARSE') {
      expect(r.error.reason).toContain('runtime error: Query timed out');
    }
  });
});
