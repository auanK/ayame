<template>
  <section
    class="scratchpad"
    aria-labelledby="scratchpad-heading"
    data-testid="mural-scratchpad"
  >
    <header class="scratchpad-header">
      <h3 id="scratchpad-heading">Scratchpad</h3>
      <div class="scratchpad-status">
        <span class="scratchpad-status-text" role="status">{{ statusLabel }}</span>
        <button
          v-if="loadError || saveError"
          type="button"
          class="btn btn-secondary btn-compact"
          data-testid="mural-scratchpad-retry"
          :disabled="loading || saving"
          @click="loadError ? load() : flushNow()"
        >Retry</button>
      </div>
    </header>

    <textarea
      ref="inputEl"
      v-model="body"
      class="scratchpad-textarea"
      data-testid="mural-scratchpad-input"
      aria-label="Quick scratchpad"
      placeholder="Quick notes…"
      @input="scheduleSave"
      @blur="flushNow"
    />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readMuralScratchpad, writeMuralScratchpad } from './api.js'

const SAVE_DELAY_MS = 500
const emit = defineEmits(['unauthorized'])

const inputEl = ref(null)
const body = ref('')
const savedBody = ref('')
const loading = ref(false)
const saving = ref(false)
const loadError = ref(false)
const saveError = ref(false)
const hasSavedOnce = ref(false)

let saveTimer = null
let queued = false
let mounted = true
let loadController = null

const dirty = computed(() => body.value !== savedBody.value)

const statusLabel = computed(() => {
  if (loading.value) return 'Loading…'
  if (loadError.value) return 'Failed to load'
  if (saveError.value) return 'Save failed'
  if (saving.value) return 'Saving…'
  if (dirty.value) return 'Unsaved'
  if (hasSavedOnce.value || body.value.length > 0) return 'Saved'
  return ''
})

const clearTimer = () => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

const load = async () => {
  if (loading.value) return
  loadController?.abort()
  loadController = typeof AbortController === 'function' ? new AbortController() : null
  loading.value = true
  loadError.value = false
  try {
    const result = await readMuralScratchpad?.(loadController?.signal)
    if (!mounted || !result) return
    const serverBody = typeof result.body === 'string' ? result.body : ''
    if (body.value === savedBody.value) {
      body.value = serverBody
    }
    savedBody.value = serverBody
  } catch (error) {
    if (!mounted || error?.name === 'AbortError') return
    if (error?.code === 'UNAUTHORIZED') emit('unauthorized')
    else loadError.value = true
  } finally {
    if (mounted) loading.value = false
  }
}

const save = async () => {
  if (saving.value) {
    queued = true
    return
  }
  const snapshot = body.value
  if (snapshot === savedBody.value) return
  saving.value = true
  saveError.value = false
  queued = false
  try {
    const result = await writeMuralScratchpad?.(snapshot)
    if (!mounted) return
    savedBody.value = typeof result?.body === 'string' ? result.body : snapshot
    hasSavedOnce.value = true
  } catch (error) {
    if (!mounted) return
    if (error?.code === 'UNAUTHORIZED') {
      emit('unauthorized')
      return
    }
    saveError.value = true
  } finally {
    if (mounted) {
      saving.value = false
      if (queued || (body.value !== savedBody.value && !saveError.value)) {
        queued = false
        void save()
      }
    }
  }
}

const scheduleSave = () => {
  saveError.value = false
  clearTimer()
  saveTimer = setTimeout(() => {
    saveTimer = null
    void save()
  }, SAVE_DELAY_MS)
}

const flushNow = () => {
  clearTimer()
  if (dirty.value) {
    void save()
  }
}

const handleVisibilityChange = () => {
  if (document.visibilityState === 'hidden') flushNow()
}

onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pagehide', flushNow)
})

onBeforeUnmount(() => {
  mounted = false
  clearTimer()
  loadController?.abort()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pagehide', flushNow)
  if (dirty.value) {
    void writeMuralScratchpad?.(body.value).catch(() => {})
  }
})
</script>

<style scoped>
.scratchpad {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--ayame-border);
  border-radius: var(--radius-sm);
  background: var(--ayame-surface);
  transition: border-color 140ms ease;
}

.scratchpad:focus-within {
  border-color: color-mix(in srgb, var(--ayame-primary) 50%, var(--ayame-border));
}

.scratchpad-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--ayame-border-subtle);
  background: var(--workspace-editor);
  flex-shrink: 0;
}

.scratchpad-header h3 {
  margin: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ayame-lavender);
}

.scratchpad-status {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.scratchpad-status-text {
  font-size: 0.74rem;
  color: var(--ayame-text-muted);
}

.scratchpad-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 0.75rem;
  border: 0;
  outline: none;
  resize: none;
  overflow-y: auto;
  background: transparent;
  color: var(--ayame-text);
  font: inherit;
  font-size: 0.87rem;
  line-height: 1.55;
  tab-size: 2;
}

.scratchpad-textarea::placeholder {
  color: var(--ayame-text-muted);
  opacity: 0.72;
}
</style>
