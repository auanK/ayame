import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MuralScratchpad from './MuralScratchpad.vue'
import * as api from './api.js'

vi.mock('./api.js', () => ({
  readMuralScratchpad: vi.fn(),
  writeMuralScratchpad: vi.fn(),
}))

describe('MuralScratchpad', () => {
  let wrapper

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    api.readMuralScratchpad.mockResolvedValue({ body: 'Initial quick note', updatedAt: 100, revision: 'r'.repeat(64) })
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('loads existing scratchpad content, debounces saves, serializes overlapping edits, and supports retry', async () => {
    let resolveFirstSave
    api.writeMuralScratchpad
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveFirstSave = (body) => resolve({ body, updatedAt: 200, revision: 's'.repeat(64) })
      }))
      .mockResolvedValueOnce({ body: 'Latest text', updatedAt: 300, revision: 't'.repeat(64) })

    wrapper = mount(MuralScratchpad)
    await flushPromises()

    const textarea = wrapper.get('[data-testid="mural-scratchpad-input"]')
    expect(textarea.element.value).toBe('Initial quick note')
    expect(textarea.attributes('maxlength')).toBeUndefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')

    // Type edit -> debounces 500ms and sends initial expectedRevision
    await textarea.setValue('First edit')
    expect(wrapper.get('[role="status"]').text()).toBe('Unsaved')
    expect(api.writeMuralScratchpad).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(500)
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(1)
    expect(api.writeMuralScratchpad).toHaveBeenNthCalledWith(1, 'First edit', 'r'.repeat(64))

    // Type again while first PUT is in flight -> waits cleanly and sends latest text + new revision
    await textarea.setValue('Latest text')
    await textarea.trigger('blur')
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(1)

    resolveFirstSave('First edit')
    await flushPromises()
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(2)
    expect(api.writeMuralScratchpad).toHaveBeenNthCalledWith(2, 'Latest text', 's'.repeat(64))
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')

    // Network failure shows Retry and recovers when clicked
    api.writeMuralScratchpad.mockRejectedValueOnce(new Error('Offline'))
    await textarea.setValue('Retry me')
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toBe('Save failed')

    api.writeMuralScratchpad.mockResolvedValueOnce({ body: 'Retry me', updatedAt: 400, revision: 'u'.repeat(64) })
    await wrapper.get('[data-testid="mural-scratchpad-retry"]').trigger('click')
    await flushPromises()
    expect(api.writeMuralScratchpad).toHaveBeenLastCalledWith('Retry me', 't'.repeat(64))
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')
  })

  it('detects concurrent remote edits before overwriting and lets user choose Overwrite or Use latest', async () => {
    const rev1 = '1'.repeat(64)
    const rev2 = '2'.repeat(64)
    const rev3 = '3'.repeat(64)
    api.readMuralScratchpad.mockResolvedValueOnce({ body: 'Initial quick note', updatedAt: 100, revision: rev1 })

    wrapper = mount(MuralScratchpad)
    await flushPromises()
    const textarea = wrapper.get('[data-testid="mural-scratchpad-input"]')

    // 1. Clean focus sync pulls newer remote content automatically
    api.readMuralScratchpad.mockResolvedValueOnce({ body: 'Updated on phone', updatedAt: 150, revision: rev2 })
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(textarea.element.value).toBe('Updated on phone')

    // 2. Dirty save hits 409 MURAL_SCRATCHPAD_CONFLICT -> warns inline without overwriting
    api.writeMuralScratchpad.mockRejectedValueOnce(Object.assign(new Error('Conflict'), {
      code: 'MURAL_SCRATCHPAD_CONFLICT',
      scratchpad: { body: 'Someone else wrote this', updatedAt: 200, revision: rev3 },
    }))
    await textarea.setValue('My local draft')
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()

    expect(textarea.element.value).toBe('My local draft')
    expect(wrapper.get('[data-testid="mural-scratchpad-conflict"]').text()).toContain('Updated elsewhere')
    expect(wrapper.get('[role="status"]').text()).toBe('Conflict')

    // Typing while conflicted does not autosave over the remote edit
    await textarea.setValue('My local draft v2')
    await vi.advanceTimersByTimeAsync(600)
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(1)

    // Choosing Overwrite saves with latest known server revision (rev3)
    api.writeMuralScratchpad.mockResolvedValueOnce({ body: 'My local draft v2', updatedAt: 250, revision: '4'.repeat(64) })
    await wrapper.get('[data-testid="mural-scratchpad-overwrite"]').trigger('click')
    await flushPromises()
    expect(api.writeMuralScratchpad).toHaveBeenLastCalledWith('My local draft v2', rev3)
    expect(wrapper.find('[data-testid="mural-scratchpad-conflict"]').exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')

    // 3. Focus check while dirty warns immediately and Use latest adopts server text
    await textarea.setValue('Unsaved local text')
    api.readMuralScratchpad.mockResolvedValueOnce({ body: 'Newer server text', updatedAt: 300, revision: '5'.repeat(64) })
    window.dispatchEvent(new Event('focus'))
    await flushPromises()

    expect(wrapper.find('[data-testid="mural-scratchpad-conflict"]').exists()).toBe(true)
    expect(textarea.element.value).toBe('Unsaved local text')

    await wrapper.get('[data-testid="mural-scratchpad-use-server"]').trigger('click')
    expect(textarea.element.value).toBe('Newer server text')
    expect(wrapper.find('[data-testid="mural-scratchpad-conflict"]').exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')
  })

  it('emits unauthorized when reading or saving returns 401', async () => {
    api.readMuralScratchpad.mockRejectedValueOnce(Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' }))
    wrapper = mount(MuralScratchpad)
    await flushPromises()
    expect(wrapper.emitted('unauthorized')).toHaveLength(1)
  })
})
