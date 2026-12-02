<template>
  <section
    class="scratchpad"
    aria-label="Quick scratchpad"
    data-testid="mural-scratchpad"
  >
    <div
      v-if="conflict"
      class="scratchpad-conflict"
      data-testid="mural-scratchpad-conflict"
      role="alert"
    >
      <span class="scratchpad-conflict-text">Updated elsewhere. Replace with your text?</span>
      <div class="scratchpad-conflict-actions">
        <button
          type="button"
          class="btn btn-secondary btn-compact"
          data-testid="mural-scratchpad-use-server"
          :disabled="saving"
          @click="useServerVersion"
        >
          <Download :size="14" aria-hidden="true" />
          Use latest
        </button>
        <button
          type="button"
          class="btn btn-primary btn-compact"
          data-testid="mural-scratchpad-overwrite"
          :disabled="saving"
          @click="overwriteWithMine"
        >
          <Save :size="14" aria-hidden="true" />
          Overwrite
        </button>
      </div>
    </div>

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

    <div
      class="scratchpad-status"
      :class="{ 'scratchpad-status--visible': loading || saving || dirty || loadError || saveError || Boolean(conflict) }"
    >
      <span class="scratchpad-status-text" role="status">{{ statusLabel }}</span>
      <button
        v-if="(loadError || saveError) && !conflict"
        type="button"
        class="scratchpad-inline-btn"
        data-testid="mural-scratchpad-retry"
        :disabled="loading || saving"
        @click="loadError ? load() : flushNow()"
      >
        <RefreshCw :size="14" aria-hidden="true" />
        Retry
      </button>
    </div>
  </section>
</template>

<script setup>
import { Download, RefreshCw, Save } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readMuralScratchpad, writeMuralScratchpad } from './api.js'

const SAVE_DELAY_MS = 500
const emit = defineEmits(['unauthorized'])

const inputEl = ref(null)
const body = ref('')
const savedBody = ref('')
const serverRevision = ref(null)
const conflict = ref(null)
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
  if (conflict.value) return 'Conflict'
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

const load = async ({ silent = false } = {}) => {
  if (loading.value || (silent && (saving.value || conflict.value))) return
  loadController?.abort()
  loadController = typeof AbortController === 'function' ? new AbortController() : null
  if (!silent) {
    loading.value = true
    loadError.value = false
  }
  try {
    const result = await readMuralScratchpad?.(loadController?.signal)
    if (!mounted || !result) return
    const serverBody = typeof result.body === 'string' ? result.body : ''
    const nextRevision = typeof result.revision === 'string' ? result.revision : null

    if (silent) {
      if (nextRevision && serverRevision.value && nextRevision !== serverRevision.value) {
        if (!dirty.value) {
          body.value = serverBody
          savedBody.value = serverBody
          serverRevision.value = nextRevision
        } else {
          clearTimer()
          queued = false
          conflict.value = {
            body: serverBody,
            updatedAt: result.updatedAt ?? 0,
            revision: nextRevision,
          }
        }
      }
      return
    }

    if (!dirty.value) {
      body.value = serverBody
      savedBody.value = serverBody
      serverRevision.value = nextRevision
    } else if (nextRevision && serverRevision.value && nextRevision !== serverRevision.value) {
      conflict.value = {
        body: serverBody,
        updatedAt: result.updatedAt ?? 0,
        revision: nextRevision,
      }
    } else if (!serverRevision.value && nextRevision) {
      serverRevision.value = nextRevision
    }
  } catch (error) {
    if (!mounted || error?.name === 'AbortError') return
    if (error?.code === 'UNAUTHORIZED') emit('unauthorized')
    else if (!silent) loadError.value = true
  } finally {
    if (mounted && !silent) loading.value = false
  }
}

const save = async (overrideExpectedRevision) => {
  if (conflict.value && overrideExpectedRevision === undefined) return
  if (saving.value) {
    queued = true
    return
  }
  const snapshot = body.value
  const expectedRevision = overrideExpectedRevision !== undefined ? overrideExpectedRevision : serverRevision.value
  if (snapshot === savedBody.value && overrideExpectedRevision === undefined) return

  saving.value = true
  saveError.value = false
  queued = false
  try {
    const result = await writeMuralScratchpad?.(snapshot, expectedRevision)
    if (!mounted) return
    savedBody.value = typeof result?.body === 'string' ? result.body : snapshot
    if (typeof result?.revision === 'string') {
      serverRevision.value = result.revision
    }
    conflict.value = null
    hasSavedOnce.value = true
  } catch (error) {
    if (!mounted) return
    if (error?.code === 'UNAUTHORIZED') {
      emit('unauthorized')
      return
    }
    if (error?.code === 'MURAL_SCRATCHPAD_CONFLICT') {
      clearTimer()
      queued = false
      conflict.value = error.scratchpad ?? { body: '', updatedAt: 0, revision: null }
      return
    }
    saveError.value = true
  } finally {
    if (mounted) {
      saving.value = false
      if (!conflict.value && !saveError.value && (queued || body.value !== savedBody.value)) {
        queued = false
        void save()
      } else {
        queued = false
      }
    }
  }
}

const useServerVersion = () => {
  if (!conflict.value) return
  clearTimer()
  queued = false
  const remote = conflict.value
  body.value = typeof remote.body === 'string' ? remote.body : ''
  savedBody.value = body.value
  if (typeof remote.revision === 'string' || remote.revision === null) {
    serverRevision.value = remote.revision
  }
  conflict.value = null
  saveError.value = false
  loadError.value = false
  hasSavedOnce.value = Boolean(body.value.length)
}

const overwriteWithMine = () => {
  if (!conflict.value || saving.value) return
  clearTimer()
  queued = false
  const targetRevision = typeof conflict.value.revision === 'string' ? conflict.value.revision : null
  conflict.value = null
  void save(targetRevision)
}

const scheduleSave = () => {
  saveError.value = false
  if (conflict.value) return
  clearTimer()
  saveTimer = setTimeout(() => {
    saveTimer = null
    void save()
  }, SAVE_DELAY_MS)
}

const flushNow = () => {
  if (conflict.value) return
  clearTimer()
  if (dirty.value) {
    void save()
  }
}

const handleVisibilityChange = () => {
  if (document.visibilityState === 'hidden') flushNow()
  else if (document.visibilityState === 'visible') void load({ silent: true })
}

const handleWindowFocus = () => {
  void load({ silent: true })
}

onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('focus', handleWindowFocus)
  window.addEventListener('pagehide', flushNow)
})

onBeforeUnmount(() => {
  mounted = false
  clearTimer()
  loadController?.abort()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('focus', handleWindowFocus)
  window.removeEventListener('pagehide', flushNow)
  if (dirty.value && !conflict.value) {
    void writeMuralScratchpad?.(body.value, serverRevision.value).catch(() => {})
  }
})
</script>

<style scoped>
.scratchpad {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding-left: 1rem;
  border: 0;
  border-left: 1px solid var(--ayame-border-subtle);
  border-radius: 0;
  background: transparent;
  transition: border-color 160ms ease;
}

.scratchpad:focus-within {
  border-left-color: color-mix(in srgb, var(--ayame-primary) 38%, var(--ayame-border-subtle));
}

.scratchpad-status {
  position: absolute;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  pointer-events: none;
  opacity: 0;
  transition: opacity 160ms ease;
}

.scratchpad:hover .scratchpad-status,
.scratchpad:focus-within .scratchpad-status {
  opacity: 0.72;
}

.scratchpad-status--visible {
  opacity: 1;
}

.scratchpad-status-text {
  font-size: 0.7rem;
  color: var(--ayame-text-muted);
}

.scratchpad-inline-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ayame-lavender);
  font: inherit;
  font-size: 0.7rem;
  cursor: pointer;
  pointer-events: auto;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.scratchpad-conflict {
  display: grid;
  gap: 0.4rem;
  margin: 0 0 0.5rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--ayame-warning) 48%, var(--ayame-border));
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--ayame-warning) 10%, var(--ayame-surface));
  font-size: 0.78rem;
  color: var(--ayame-text);
  flex-shrink: 0;
}

.scratchpad-conflict-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
}

.scratchpad-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 0.1rem 0 1.5rem;
  border: 0;
  outline: none;
  resize: none;
  overflow-y: auto;
  background: transparent;
  color: var(--ayame-text);
  font: inherit;
  font-size: 0.85rem;
  line-height: 1.55;
  tab-size: 2;
}

.scratchpad-textarea::placeholder {
  color: var(--ayame-text-muted);
  opacity: 0.38;
}

@media (max-width: 960px) {
  .scratchpad {
    padding-left: 0;
    padding-top: 0.75rem;
    border-left: 0;
    border-top: 1px solid var(--ayame-border-subtle);
  }
}
</style>
