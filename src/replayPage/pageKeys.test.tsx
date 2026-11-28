import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ask } from './overlays'
import { resetOverlays } from './overlays/overlayStore'
import { usePageKeys, type KeyMap } from './pageKeys'

function Keys({ map }: { map: KeyMap }) {
  usePageKeys(map)
  return <input aria-label="field" />
}

afterEach(() => {
  cleanup()
  act(() => resetOverlays())
})

describe('the page key handler', () => {
  it('calls the handler of the key and cancels its default', () => {
    const j = vi.fn()
    render(<Keys map={{ j }} />)
    const ev = new KeyboardEvent('keydown', { key: 'J', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(j).toHaveBeenCalledTimes(1)
    expect(ev.defaultPrevented).toBe(true)
  })

  it('leaves the default alone when the handler returns false', () => {
    render(<Keys map={{ escape: () => false }} />)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('ignores keys typed in a text field', () => {
    const esc = vi.fn()
    const { getByLabelText } = render(<Keys map={{ escape: esc, a: esc }} />)
    fireEvent.keyDown(getByLabelText('field'), { key: 'Escape' })
    fireEvent.keyDown(getByLabelText('field'), { key: 'a' })
    expect(esc).not.toHaveBeenCalled()
  })

  it('ignores keys with Ctrl, Meta or Alt held, but not Shift', () => {
    const h = vi.fn()
    render(<Keys map={{ escape: h }} />)
    fireEvent.keyDown(document.body, { key: 'Escape', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: 'Escape', metaKey: true })
    fireEvent.keyDown(document.body, { key: 'Escape', altKey: true })
    expect(h).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape', shiftKey: true })
    expect(h).toHaveBeenCalledTimes(1)
  })

  it('does nothing for the blocked keys and Esc while a dialog is open', () => {
    const h = vi.fn()
    render(<Keys map={{ escape: h, ' ': h, j: h, x: h }} />)
    act(() => ask({ title: 'Sure?' }, () => {}))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.keyDown(document.body, { key: ' ' })
    fireEvent.keyDown(document.body, { key: 'j' })
    expect(h).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'x' }) // not on the blocked list
    expect(h).toHaveBeenCalledTimes(1)
  })

  it('lets a later map take a key and stops listening once nothing is mounted', () => {
    const first = vi.fn()
    const second = vi.fn()
    const a = render(<Keys map={{ k: first }} />)
    const b = render(<Keys map={{ k: second }} />)
    fireEvent.keyDown(document.body, { key: 'k' })
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1])
    b.unmount()
    fireEvent.keyDown(document.body, { key: 'k' })
    expect(first).toHaveBeenCalledTimes(1)
    a.unmount()
    fireEvent.keyDown(document.body, { key: 'k' })
    expect(first).toHaveBeenCalledTimes(1)
  })

  it('uses the newest map of a component without registering again', () => {
    const one = vi.fn()
    const two = vi.fn()
    const { rerender } = render(<Keys map={{ k: one }} />)
    rerender(<Keys map={{ k: two }} />)
    fireEvent.keyDown(document.body, { key: 'k' })
    expect([one.mock.calls.length, two.mock.calls.length]).toEqual([0, 1])
  })
})
