import { describe, expect, it } from 'vitest'
import { initialViewerState, MAX_HOUR, viewerReducer, type ViewerState } from './viewerState'

const s0: ViewerState = initialViewerState

describe('viewerReducer', () => {
  it('arranca en El Niño Costero con impacto visible y en la pestaña Motobombas', () => {
    expect(s0.scenario).toBe('nino-costero')
    expect(s0.hour).toBeGreaterThan(0)
    expect(s0.view).toBe('operador')
    expect(s0.tab).toBe('motobombas')
  })

  it('al pasar a Ciudadano usa sus pestañas y un perfil ciudadano', () => {
    const s = viewerReducer(s0, { type: 'setView', view: 'ciudadano' })
    expect(s.tab).toBe('mapa')
    expect(s.profile).toBe('pedestrian')
    expect(viewerReducer(s, { type: 'setTab', tab: 'motobombas' })).toBe(s)
  })

  it('en Reportar aniego un clic en el mapa fija el punto del reporte', () => {
    let s = viewerReducer(s0, { type: 'setView', view: 'ciudadano' })
    s = viewerReducer(s, { type: 'setTab', tab: 'reportar' })
    expect(s.pickMode).toBe('reporte')
    s = viewerReducer(s, { type: 'mapPick', position: [-79.84, -6.77] })
    expect(s.reportPoint).toEqual([-79.84, -6.77])
    expect(viewerReducer(s, { type: 'clearReportPoint' }).reportPoint).toBeNull()
  })

  it('el modo "Elegir en el mapa" fija el destino y se desactiva', () => {
    let s = viewerReducer(s0, { type: 'setPickMode', pickMode: 'destino' })
    s = viewerReducer(s, { type: 'mapPick', position: [-79.83, -6.775] })
    expect(s.destination.position).toEqual([-79.83, -6.775])
    expect(s.destination.landmarkId).toBeNull()
    expect(s.pickMode).toBe('ninguno')
  })

  it('sin modo de selección un clic no cambia nada', () => {
    expect(viewerReducer(s0, { type: 'mapPick', position: [0, 0] })).toBe(s0)
  })

  it('la reproducción avanza una hora y se detiene en +48 h', () => {
    let s = viewerReducer({ ...s0, hour: MAX_HOUR - 1 }, { type: 'setPlaying', playing: true })
    s = viewerReducer(s, { type: 'tick' })
    expect(s.hour).toBe(MAX_HOUR)
    expect(s.playing).toBe(false)
    expect(viewerReducer(s, { type: 'setPlaying', playing: true }).hour).toBe(0)
  })

  it('invertir intercambia origen y destino', () => {
    const s = viewerReducer(s0, { type: 'swapEndpoints' })
    expect(s.origin).toEqual(s0.destination)
    expect(s.destination).toEqual(s0.origin)
  })
})
