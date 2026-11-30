import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReplayPage } from './ReplayPage'
import { resetOverlays } from './overlays/overlayStore'
import { fakeReplayClient, makeView } from './testView'
import type { ReplayView } from '../lib/replayV3/types'

vi.mock('../components/WhepVideo', () => ({ WhepVideo: () => <div /> }))

class FakeResizeObserver {
  observe() {}
  disconnect() {}
}

const SEC = 1_000_000_000n
const T0 = 1_000_000_000_000n
const ns = (s: number) => (T0 + BigInt(Math.round(s * 1000)) * (SEC / 1000n)).toString()
const utc = (s: number) => new Date(Date.parse('2026-01-01T12:00:00.000Z') + s * 1000).toISOString()
const inst = (s: number) => ({ t: ns(s), utc: utc(s) })

/** A recording of an hour, played off live at `speed` (0 is paused), the playhead at `at` seconds. */
function viewOf(speed: number, at = 1800, live: boolean | null = false): ReplayView {
  const v = makeView({ motion: { live, speed, cursor: { at: inst(at), frame: { utc: utc(at), frameInSecond: 0 } } } })
  return { ...v, range: { start: inst(0), liveEdge: inst(3601.5), liveEdgeEstimate: null, end: null }, liveMargin: { ms: 1500, source: 'set' } }
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})
afterEach(() => {
  cleanup()
  act(() => resetOverlays())
  vi.unstubAllGlobals()
})

/** PGM plays at 100 %, clip player B is paused at 0 %. */
function setup({ prvClip = true, mode = 'both' }: { prvClip?: boolean; mode?: string } = {}) {
  localStorage.setItem('rp.viewMode', mode)
  const pgm = fakeReplayClient(viewOf(1))
  const b = fakeReplayClient(viewOf(0, 900))
  const out = render(<ReplayPage title="G" client={pgm.client} clientB={b.client} prvClip={prvClip} programUrl="p" previewUrl="v" />)
  const vid = (id: 'vid' | 'vid2') => out.container.querySelector<HTMLElement>(`#${id}`)!
  // The fader is a new element after a switch of the active screen, so it is looked up each time.
  const fader = () => {
    const el = out.container.querySelector<HTMLElement>('#fader')!
    el.getBoundingClientRect = () => ({ top: 0, bottom: 1000, height: 1000, left: 0, right: 72, width: 72, x: 0, y: 0, toJSON: () => ({}) })
    Object.defineProperty(el, 'offsetHeight', { value: 1000, configurable: true })
    el.setPointerCapture = vi.fn()
    return el
  }
  const readout = () => out.container.querySelector('#spdV')!.textContent
  const bar = () => {
    const el = document.getElementById('bar')!
    el.getBoundingClientRect = () => ({ left: 100, width: 400, right: 500, top: 0, bottom: 18, height: 18, x: 100, y: 0, toJSON() {} })
    el.setPointerCapture = vi.fn()
    return el
  }
  const prv = () => fireEvent.pointerDown(vid('vid2'))
  const pgmScreen = () => fireEvent.pointerDown(vid('vid'))
  return { ...out, pgm, b, fader, readout, bar, prv, pgmScreen }
}
const key = (k: string, init: object = {}) => fireEvent.keyDown(window, { key: k, ...init })
const none = (...s: { send: { mock: { calls: unknown[] } } }[]) => s.forEach((x) => expect(x.send.mock.calls).toEqual([]))
const cmds = (s: { send: { mock: { calls: unknown[][] } } }) => s.send.mock.calls.map((c) => (c[0] as { cmd: string }).cmd)

describe('PGM active', () => {
  it('Space, J, L and the arrows go to the PGM client only', () => {
    const m = setup()
    key(' ')
    expect(m.pgm.send).toHaveBeenCalledWith({ cmd: 'pause' })
    key('j')
    key('l')
    key('ArrowLeft')
    expect(cmds(m.pgm).length).toBeGreaterThan(1)
    none(m.b)
  })
  it('the buttons go to PGM and show its state', () => {
    const m = setup()
    expect(m.container.querySelector('#playBtn')!.getAttribute('aria-label')).toBe('Pause')
    fireEvent.click(m.container.querySelector('#playBtn')!)
    expect(m.pgm.send).toHaveBeenCalledWith({ cmd: 'pause' })
    none(m.b)
  })
})

describe('PRV active with a clip on PRV (clip player B)', () => {
  it('Space plays B, and nothing goes to PGM', () => {
    const m = setup()
    m.prv()
    key(' ')
    expect(m.b.send).toHaveBeenCalledWith({ cmd: 'play', speed: 1 })
    none(m.pgm)
  })
  it('shows B paused on the play button', () => {
    const m = setup()
    m.prv()
    expect(m.container.querySelector('#playBtn')!.getAttribute('aria-label')).toBe('Play')
  })
  it('J, K, L, arrows, N and the jump buttons go to B only', () => {
    const m = setup()
    m.prv()
    key('j')
    key('l')
    key('k')
    key('ArrowRight')
    key('ArrowLeft', { shiftKey: true })
    key('n')
    fireEvent.click(m.container.querySelector('.rp-transport button')!)
    expect(cmds(m.b).length).toBeGreaterThanOrEqual(5)
    none(m.pgm)
  })
  it('the timeline scrubs B only', () => {
    const m = setup()
    m.prv()
    const bar = m.bar()
    fireEvent.pointerDown(bar, { clientX: 300, button: 0, pointerId: 1 })
    fireEvent.pointerUp(bar, { clientX: 300, button: 0, pointerId: 1 })
    expect(m.b.send).toHaveBeenCalled()
    none(m.pgm)
  })
  it('the fader ramps B only', () => {
    const m = setup()
    m.prv()
    const y = (p: number) => 986 - (p / 100) * 972 // the fader's travel: 0 % at the bottom, the top is 200 %
    fireEvent.pointerDown(m.fader(), { clientY: y(0), button: 0, pointerId: 1 })
    fireEvent.pointerMove(m.fader(), { clientY: y(80), pointerId: 1 })
    fireEvent.pointerUp(m.fader(), { clientY: y(80), pointerId: 1 })
    expect(cmds(m.b)).toContain('ramp')
    none(m.pgm)
  })
  it('a PGM clip keeps playing: nothing is sent to PGM while PRV is driven, and switching sends nothing', () => {
    const m = setup()
    m.prv()
    key(' ')
    key('ArrowLeft')
    m.pgmScreen()
    m.prv()
    none(m.pgm)
  })
})

describe('switching the active screen', () => {
  it('moves the fader to that screen at once, and back', () => {
    const m = setup()
    expect(m.readout()).toBe('100%')
    m.prv()
    expect(m.readout()).toBe('0%')
    m.pgmScreen()
    expect(m.readout()).toBe('100%')
  })
  it('sends nothing to either client', () => {
    const m = setup()
    m.prv()
    m.pgmScreen()
    none(m.pgm, m.b)
  })
})

describe('PRV active on a camera (no clip on PRV)', () => {
  it('the keys, buttons, timeline and fader send nothing to either client', () => {
    const m = setup({ prvClip: false })
    m.prv()
    for (const k of [' ', 'j', 'k', 'l', 'n', 'ArrowLeft', 'ArrowRight']) key(k)
    key(' ', { shiftKey: true })
    key('ArrowLeft', { shiftKey: true })
    m.container.querySelectorAll('.rp-transport button').forEach((b) => fireEvent.click(b))
    const bar = m.bar()
    fireEvent.pointerDown(bar, { clientX: 300, button: 0, pointerId: 1 })
    fireEvent.pointerUp(bar, { clientX: 300, button: 0, pointerId: 1 })
    const y = (p: number) => 986 - (p / 100) * 972 // the fader's travel: 0 % at the bottom, the top is 200 %
    fireEvent.pointerDown(m.fader(), { clientY: y(80), button: 0, pointerId: 1 })
    fireEvent.pointerMove(m.fader(), { clientY: y(40), pointerId: 1 })
    fireEvent.pointerUp(m.fader(), { clientY: y(40), pointerId: 1 })
    none(m.pgm, m.b)
  })
  it('PGM still acts on PGM when it is active again', () => {
    const m = setup({ prvClip: false })
    m.prv()
    m.pgmScreen()
    key(' ')
    expect(m.pgm.send).toHaveBeenCalledWith({ cmd: 'pause' })
    none(m.b)
  })
})
