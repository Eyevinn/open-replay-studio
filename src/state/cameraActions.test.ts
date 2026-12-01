import { beforeEach, describe, expect, it, vi } from 'vitest'

const createClip = vi.fn()
const patchClip = vi.fn()
const createPlaylist = vi.fn()
const patchPlaylist = vi.fn()
let n = 0
vi.mock('../lib/libraryApi', () => ({
  libraryId: (kind: string) => `${kind}:${++n}`,
  libraryApi: {
    createClip: (c: unknown) => createClip(c),
    patchClip: (id: string, p: unknown) => patchClip(id, p),
    createPlaylist: (p: unknown) => createPlaylist(p),
    patchPlaylist: (id: string, p: unknown) => patchPlaylist(id, p),
    load: vi.fn().mockResolvedValue({ marks: [], clips: [], playlists: [] }),
  },
}))

import { act, renderHook } from '@testing-library/react'
import { actions, useData } from './store'

const state = renderHook(() => useData())
const now = () => state.result.current

describe('the camera of a clip and of a playlist entry (#57)', () => {
  beforeEach(() => {
    for (const f of [createClip, patchClip, createPlaylist, patchPlaylist]) f.mockReset().mockResolvedValue({ number: 1 })
  })

  it('setClipCamera shows at once and patches the stream id and the camera key', async () => {
    actions.setCameras('g1', [{ flowId: 'cam-1', key: 'k1' }, { flowId: 'cam-2', key: 'k2' }])
    const clip = await actions.saveClip({ groupId: 'g1', streamId: 'cam-1', inT: '1', outT: '2', at: 0, durationMs: 0 })
    patchClip.mockClear()
    act(() => actions.setClipCamera(clip.id, 'cam-2'))
    expect(now().clips.find((c) => c.id === clip.id)).toMatchObject({ streamId: 'cam-2', cameraKey: 'k2' })
    await actions.settled()
    expect(patchClip).toHaveBeenCalledWith(clip.id, { streamId: 'cam-2', cameraKey: 'k2' })
    actions.setClipCamera(clip.id, 'cam-2') // already its camera: nothing is sent
    await actions.settled()
    expect(patchClip).toHaveBeenCalledTimes(1)
  })

  it('setItemCamera changes one entry only and sends the playlist', async () => {
    const clip = await actions.saveClip({ groupId: 'g1', streamId: 'cam-1', inT: '1', outT: '2', at: 0, durationMs: 0 })
    const pid = actions.createPlaylist('P', 'g1')
    await actions.addItem(pid, clip.id)
    await actions.addItem(pid, clip.id)
    patchPlaylist.mockClear()
    act(() => actions.setItemCamera(pid, 1, 'cam-2'))
    const items = now().playlists.find((p) => p.id === pid)!.items
    expect(items.map((i) => i.streamId)).toEqual([undefined, 'cam-2'])
    expect(now().clips.find((c) => c.id === clip.id)!.streamId).toBe('cam-1') // the clip itself is unchanged
    await actions.settled()
    expect(patchPlaylist).toHaveBeenCalledTimes(1)
    expect(patchPlaylist.mock.calls[0]![1].items[1].streamId).toBe('cam-2')
  })
})
