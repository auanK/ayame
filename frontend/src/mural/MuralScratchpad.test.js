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
    api.readMuralScratchpad.mockResolvedValue({ body: 'Initial quick note', updatedAt: 100 })
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('loads existing scratchpad content, debounces saves, serializes overlapping edits, and supports retry', async () => {
    let resolveFirstSave
    api.writeMuralScratchpad
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveFirstSave = (body) => resolve({ body, updatedAt: 200 })
      }))
      .mockResolvedValueOnce({ body: 'Latest text', updatedAt: 300 })

    wrapper = mount(MuralScratchpad)
    await flushPromises()

    const textarea = wrapper.get('[data-testid="mural-scratchpad-input"]')
    expect(textarea.element.value).toBe('Initial quick note')
    expect(textarea.attributes('maxlength')).toBeUndefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')

    // Type edit -> debounces 500ms
    await textarea.setValue('First edit')
    expect(wrapper.get('[role="status"]').text()).toBe('Unsaved')
    expect(api.writeMuralScratchpad).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(500)
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(1)
    expect(api.writeMuralScratchpad).toHaveBeenNthCalledWith(1, 'First edit')

    // Type again while first PUT is in flight -> waits cleanly and sends latest text after
    await textarea.setValue('Latest text')
    await textarea.trigger('blur')
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(1)

    resolveFirstSave('First edit')
    await flushPromises()
    expect(api.writeMuralScratchpad).toHaveBeenCalledTimes(2)
    expect(api.writeMuralScratchpad).toHaveBeenNthCalledWith(2, 'Latest text')
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')

    // Network failure shows Retry and recovers when clicked
    api.writeMuralScratchpad.mockRejectedValueOnce(new Error('Offline'))
    await textarea.setValue('Retry me')
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toBe('Save failed')

    api.writeMuralScratchpad.mockResolvedValueOnce({ body: 'Retry me', updatedAt: 400 })
    await wrapper.get('[data-testid="mural-scratchpad-retry"]').trigger('click')
    await flushPromises()
    expect(api.writeMuralScratchpad).toHaveBeenLastCalledWith('Retry me')
    expect(wrapper.get('[role="status"]').text()).toBe('Saved')
  })

  it('emits unauthorized when reading or saving returns 401', async () => {
    api.readMuralScratchpad.mockRejectedValueOnce(Object.assign(new Error('UNAUTHORIZED'), { code: 'UNAUTHORIZED' }))
    wrapper = mount(MuralScratchpad)
    await flushPromises()
    expect(wrapper.emitted('unauthorized')).toHaveLength(1)
  })
})
