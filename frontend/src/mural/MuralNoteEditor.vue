<template>
  <div
    class="mural-sheet-backdrop"
    @click.self="!locked && emit('close')"
  >
    <div
      class="mural-sheet"
      :class="{
        'mural-sheet--image-only': imageOnly,
        'mural-sheet--has-bg': Boolean(imageUrl && !imageOnly),
      }"
      :data-mural-color="draft.color"
      :style="{ '--mural-accent': muralAccent(draft.color) }"
      data-testid="mural-note-editor"
      role="dialog"
      aria-modal="true"
      :aria-label="imageOnly ? 'Image card' : existing ? 'Note' : 'New note'"
      @keydown.tab="cycleFocus"
    >
      <div v-if="imageUrl && imageOnly" class="mural-sheet-hero">
        <img :src="imageUrl" :alt="imageOnly ? draft.title || 'Mural image' : ''" decoding="async" />
        <button
          v-if="imageOnly && canResize && !trashed"
          type="button"
          class="mural-hero-resize-btn"
          data-testid="mural-note-resize"
          :disabled="locked || conflict"
          @click="emit('start-resize')"
        >
          <Maximize2 :size="14" aria-hidden="true" />
          <span>Resize</span>
        </button>
      </div>
      <template v-else-if="imageUrl && !showFramePicker">
        <img
          class="mural-sheet-bg-image"
          :src="imageUrl"
          :style="{ objectPosition: `${draft.imagePositionX ?? 50}% ${draft.imagePositionY ?? 50}%` }"
          alt=""
          decoding="async"
        />
        <div class="mural-sheet-bg-scrim" aria-hidden="true" />
      </template>

      <div v-if="showFramePicker && imageUrl && !imageOnly && !trashed" class="mural-frame-view">
        <div class="mural-frame-header">
          <span class="mural-frame-title">Frame background</span>
          <button
            type="button"
            class="btn btn-secondary btn-compact"
            @click="showFramePicker = false"
          >
            <Check :size="14" aria-hidden="true" />
            Done
          </button>
        </div>
        <ImagePositionPicker
          :image-url="imageUrl"
          :position-x="draft.imagePositionX ?? 50"
          :position-y="draft.imagePositionY ?? 50"
          :target-ratio="cardAspect"
          :tint-color="muralAccent(draft.color)"
          :preview-title="draft.title || (!draft.body ? 'Untitled' : '')"
          :preview-body="draft.body"
          :disabled="locked || conflict"
          @change="({ x, y }) => emit('change', { imagePositionX: x, imagePositionY: y })"
        />
      </div>

      <div v-else class="mural-sheet-body">
        <div class="mural-sheet-title-row">
          <input
            ref="titleInput"
            class="mural-sheet-title"
            data-testid="mural-note-title"
            :value="draft.title"
            :disabled="locked || trashed"
            :placeholder="imageOnly ? 'Add a caption…' : 'Title'"
            :aria-label="imageOnly ? 'Caption' : 'Title'"
            @input="emit('change', { title: $event.target.value })"
            @keydown.enter.prevent="!imageOnly && !trashed && bodyInput?.focus()"
          />
          <button
            v-if="!imageOnly && canResize && !trashed"
            type="button"
            class="mural-ghost-btn"
            data-testid="mural-note-resize"
            :disabled="locked || conflict"
            title="Resize image on board"
            @click="emit('start-resize')"
          >
            <Maximize2 :size="14" aria-hidden="true" />
            <span>Resize</span>
          </button>
          <button
            v-if="!draft.archived && !trashed"
            type="button"
            class="mural-ghost-btn mural-pin-btn"
            :aria-pressed="draft.pinned"
            :disabled="locked"
            :title="draft.pinned ? 'Unpin note' : 'Pin note'"
            @click="emit('change', { pinned: !draft.pinned })"
          >
            <Pin :size="14" aria-hidden="true" />
            <span>{{ draft.pinned ? 'Unpin' : 'Pin' }}</span>
          </button>
        </div>

        <textarea
          v-if="!imageOnly"
          ref="bodyInput"
          class="mural-sheet-textarea"
          data-testid="mural-note-body"
          :value="draft.body"
          :disabled="locked || trashed"
          placeholder="Take a note…"
          aria-label="Note"
          rows="4"
          @input="handleBodyInput"
          @keydown.ctrl.enter.prevent="!locked && !conflict && emit('close')"
          @keydown.meta.enter.prevent="!locked && !conflict && emit('close')"
        />

        <p v-if="trashed" class="mural-trashed-notice">This {{ imageOnly ? 'image' : 'note' }} is in the trash.</p>

        <div v-if="conflict || error || confirmDelete" class="mural-sheet-alerts">
          <p v-if="conflict" class="error-message" role="alert">This note changed in another session. Choose which version to keep.</p>
          <p v-else-if="error" class="error-message" role="alert">{{ error }}</p>

          <div v-if="confirmDelete && !conflict" class="mural-sheet-banner">
            <span>Permanently delete this {{ imageOnly ? 'image' : 'note' }}?</span>
            <button type="button" class="btn btn-secondary btn-compact" :disabled="locked" @click="confirmDelete = false">
              <X :size="14" aria-hidden="true" />
              Cancel
            </button>
            <button type="button" class="btn btn-danger btn-compact" :disabled="locked" @click="emit('delete')">
              <Trash2 :size="14" aria-hidden="true" />
              Confirm deletion
            </button>
          </div>

          <div v-if="conflict" class="mural-sheet-banner">
            <button type="button" class="btn btn-secondary btn-compact" @click="emit('use-server')">
              <Download :size="14" aria-hidden="true" />
              Use server version
            </button>
            <button type="button" class="btn btn-secondary btn-compact" @click="emit('keep-mine')">
              <Save :size="14" aria-hidden="true" />
              Save my version
            </button>
          </div>
          <div v-else-if="error && dirty" class="mural-sheet-banner">
            <button type="button" class="btn btn-secondary btn-compact" @click="emit('discard')">
              <Undo2 :size="14" aria-hidden="true" />
              Discard changes
            </button>
            <button type="button" class="btn btn-secondary btn-compact" @click="emit('retry')">
              <RefreshCw :size="14" aria-hidden="true" />
              Retry save
            </button>
          </div>
        </div>
      </div>

      <footer class="mural-sheet-toolbar">
        <div class="mural-toolbar-left">
          <template v-if="!trashed">
            <div class="mural-colors" role="group" aria-label="Card color">
              <button
                v-for="color in muralColors"
                :key="color.id"
                type="button"
                class="mural-swatch"
                :style="{ '--swatch': color.accent }"
                :aria-pressed="draft.color === color.id"
                :aria-label="color.label"
                :title="color.label"
                :data-color="color.id"
                :disabled="locked"
                @click="emit('change', { color: color.id })"
              />
            </div>

            <span class="mural-toolbar-divider" aria-hidden="true" />

            <input ref="imageInput" type="file" :accept="MURAL_IMAGE_TYPES.join(',')" class="sr-only-input" tabindex="-1" @change="selectImage" />
            <button
              type="button"
              class="mural-ghost-btn"
              :disabled="locked || conflict || (!existing && !dirty)"
              @click="imageInput?.click()"
            >
              <Image :size="14" aria-hidden="true" />
              <span>{{ imageOnly ? 'Replace image' : imageUrl ? 'Replace background' : 'Add background' }}</span>
            </button>

            <button
              v-if="imageUrl && !imageOnly"
              type="button"
              class="mural-ghost-btn"
              data-testid="mural-note-frame"
              :aria-pressed="showFramePicker"
              :disabled="locked || conflict"
              @click="showFramePicker = !showFramePicker"
            >
              <Crop :size="14" aria-hidden="true" />
              Frame
            </button>

            <button
              v-if="imageUrl && !imageOnly"
              type="button"
              class="mural-ghost-btn"
              :disabled="locked || conflict"
              @click="emit('remove-image')"
            >
              <ImageMinus :size="14" aria-hidden="true" />
              Remove background
            </button>

            <button
              v-if="existing"
              type="button"
              class="mural-ghost-btn"
              :disabled="locked || conflict"
              @click="emit('archive')"
            >
              <component :is="draft.archived ? RotateCcw : Archive" :size="14" aria-hidden="true" />
              {{ draft.archived ? 'Restore' : 'Archive' }}
            </button>

            <button
              v-if="existing"
              type="button"
              class="mural-ghost-btn mural-ghost-btn--danger"
              :disabled="locked || conflict"
              @click="emit('trash')"
            >
              <Trash2 :size="14" aria-hidden="true" />
              Move to trash
            </button>
          </template>

          <template v-else>
            <button
              type="button"
              class="mural-ghost-btn"
              :disabled="locked || conflict"
              @click="emit('restore')"
            >
              <RotateCcw :size="14" aria-hidden="true" />
              Restore
            </button>
            <button
              type="button"
              class="mural-ghost-btn mural-ghost-btn--danger"
              :disabled="locked || conflict || confirmDelete"
              @click="confirmDelete = true"
            >
              <Trash2 :size="14" aria-hidden="true" />
              Delete permanently
            </button>
          </template>
        </div>

        <div class="mural-toolbar-right">
          <span class="mural-save-status" role="status">{{ trashed ? '' : imageBusy ? 'Updating image…' : saving ? 'Saving…' : dirty ? 'Unsaved' : existing ? 'Saved' : '' }}</span>
          <button
            type="button"
            class="mural-done-btn"
            data-testid="mural-note-done"
            :disabled="locked || conflict"
            @click="emit('close')"
          >
            <Check :size="14" aria-hidden="true" />
            Done
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { Archive, Check, Crop, Download, Image, ImageMinus, Maximize2, Pin, RefreshCw, RotateCcw, Save, Trash2, Undo2, X } from '@lucide/vue'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { MURAL_IMAGE_TYPES } from '../../../shared/mural.js'
import ImagePositionPicker from '../components/ImagePositionPicker.vue'
import { muralAccent, muralColors } from './colors.js'

const props = defineProps({
  draft: { type: Object, required: true },
  existing: { type: Boolean, required: true },
  dirty: { type: Boolean, required: true },
  saving: { type: Boolean, required: true },
  locked: { type: Boolean, required: true },
  trashed: { type: Boolean, default: false },
  canResize: { type: Boolean, default: false },
  canMoveUp: { type: Boolean, default: false },
  canMoveDown: { type: Boolean, default: false },
  conflict: { type: Boolean, required: true },
  error: { type: String, required: true },
  imageOnly: { type: Boolean, required: true },
  imageUrl: { type: String, default: '' },
  imageBusy: { type: Boolean, required: true },
})

const emit = defineEmits(['change', 'close', 'move', 'archive', 'trash', 'restore', 'delete', 'start-resize', 'use-server', 'keep-mine', 'retry', 'discard', 'upload-image', 'remove-image'])

const confirmDelete = ref(false)
const showFramePicker = ref(false)
const cardAspect = ref(260 / 150)
const titleInput = ref(null)
const bodyInput = ref(null)
const imageInput = ref(null)

const resizeTextarea = () => {
  const el = bodyInput.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

const handleBodyInput = (event) => {
  emit('change', { body: event.target.value })
  resizeTextarea()
}

const selectImage = (event) => {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) emit('upload-image', file)
}

const cycleFocus = (event) => {
  const controls = [...event.currentTarget.querySelectorAll('button, input, textarea')]
    .filter((control) => control.tabIndex >= 0 && !control.matches(':disabled'))
  const first = controls[0]
  const last = controls.at(-1)
  if (event.shiftKey ? event.target === first : event.target === last) {
    event.preventDefault()
    if (event.shiftKey) last?.focus()
    else first?.focus()
  }
}

const handleKeydown = (event) => {
  if (event.key === 'Escape' && !props.locked) {
    emit('close')
  }
}

function measureCardAspect() {
  const id = props.draft?.id
  if (!id || typeof document === 'undefined') return
  const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id
  const tile = document.querySelector(`[data-mural-tile="${safeId}"]`)
  if (!tile) return
  const rect = tile.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    cardAspect.value = Math.max(0.6, Math.min(4, rect.width / rect.height))
  }
}

watch(() => props.conflict, (conflict) => { if (conflict) confirmDelete.value = false })
watch(() => props.draft.body, () => { void nextTick(resizeTextarea) })
watch(showFramePicker, (open) => {
  if (open) measureCardAspect()
})
watch(() => props.imageUrl, (nextUrl, prevUrl) => {
  if (!nextUrl || props.imageOnly || props.trashed) {
    showFramePicker.value = false
  } else if (nextUrl !== prevUrl) {
    showFramePicker.value = true
  }
})

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  if (props.trashed) return
  if (props.imageOnly) titleInput.value?.focus()
  else {
    bodyInput.value?.focus()
    resizeTextarea()
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<style scoped>
.mural-sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: var(--ayame-scrim);
}

.mural-sheet {
  width: min(100%, 38rem);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--mural-accent) 34%, var(--ayame-border));
  background: color-mix(in srgb, var(--mural-accent) 13%, var(--ayame-surface));
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.52);
  color: var(--ayame-text);
  transition: background-color 180ms ease, border-color 180ms ease;
  animation: mural-sheet-enter 140ms cubic-bezier(0.2, 0, 0, 1);
}

.mural-sheet--image-only {
  width: min(100%, 52rem);
}

.mural-sheet--has-bg {
  position: relative;
}

.mural-sheet-bg-image {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}

.mural-sheet-bg-scrim {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: color-mix(in srgb, color-mix(in srgb, var(--mural-accent) 30%, var(--ayame-surface)) 76%, transparent);
  transition: background-color 180ms ease;
}

.mural-sheet--has-bg .mural-sheet-body,
.mural-sheet--has-bg .mural-sheet-toolbar {
  position: relative;
  z-index: 2;
}

.mural-sheet--has-bg .mural-sheet-body {
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.mural-sheet--has-bg .mural-sheet-toolbar {
  background: color-mix(in srgb, color-mix(in srgb, var(--mural-accent) 22%, var(--ayame-surface)) 82%, transparent);
  backdrop-filter: blur(8px);
}

.mural-sheet--has-bg .mural-ghost-btn {
  color: color-mix(in srgb, var(--ayame-text) 86%, var(--ayame-text-muted));
}

@keyframes mural-sheet-enter {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.mural-sheet-hero {
  position: relative;
  width: 100%;
  background: color-mix(in srgb, var(--mural-accent) 6%, var(--ayame-background));
  display: flex;
  justify-content: center;
  border-bottom: 1px solid color-mix(in srgb, var(--mural-accent) 18%, var(--ayame-border));
}

.mural-sheet-hero img {
  display: block;
  width: 100%;
  max-height: min(40vh, 22rem);
  object-fit: cover;
}

.mural-sheet--image-only .mural-sheet-hero img {
  width: auto;
  max-width: 100%;
  max-height: min(68vh, 42rem);
  object-fit: contain;
}

.mural-hero-resize-btn {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--mural-accent) 35%, var(--ayame-border));
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--ayame-surface) 84%, transparent);
  backdrop-filter: blur(6px);
  color: var(--ayame-text);
  font: inherit;
  font-size: 0.79rem;
  cursor: pointer;
}

.mural-hero-resize-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ayame-surface) 96%, transparent);
}

.mural-sheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1rem 1.15rem 0.65rem;
}

.mural-sheet-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.mural-sheet-title {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  padding: 0.15rem 0;
  color: var(--ayame-text);
  font: inherit;
  font-size: 1.12rem;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.mural-sheet--image-only .mural-sheet-title {
  font-size: 0.98rem;
  font-weight: 500;
}

.mural-sheet-title::placeholder,
.mural-sheet-textarea::placeholder {
  color: var(--ayame-text-muted);
  opacity: 0.72;
}

.mural-sheet-textarea {
  width: 100%;
  min-height: 7.5rem;
  max-height: 52vh;
  overflow-y: auto;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  padding: 0.1rem 0 0.25rem;
  color: var(--ayame-text);
  font: inherit;
  font-size: 0.94rem;
  line-height: 1.58;
}

.mural-trashed-notice {
  margin: 0.15rem 0 0;
  color: var(--ayame-text-muted);
  font-size: 0.79rem;
}

.mural-sheet-alerts {
  display: grid;
  gap: 0.5rem;
  padding-top: 0.35rem;
}

.mural-sheet-alerts .error-message {
  margin: 0;
}

.mural-sheet-banner {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  font-size: 0.84rem;
}

.mural-sheet-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.55rem 0.75rem;
  padding: 0.6rem 1.05rem;
  border-top: 1px solid color-mix(in srgb, var(--mural-accent) 20%, var(--ayame-border));
  background: color-mix(in srgb, var(--mural-accent) 8%, var(--ayame-surface));
}

.mural-toolbar-left,
.mural-toolbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.mural-colors {
  display: flex;
  align-items: center;
  gap: 0.32rem;
}

.mural-swatch {
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border: 1.5px solid var(--swatch);
  border-radius: 50%;
  background: color-mix(in srgb, var(--swatch) 35%, var(--ayame-surface));
  cursor: pointer;
  transition: transform 100ms ease, box-shadow 120ms ease;
}

.mural-swatch:hover:not(:disabled) {
  transform: scale(1.1);
}

.mural-swatch[aria-pressed='true'] {
  box-shadow: inset 0 0 0 2.5px var(--ayame-surface);
  background: var(--swatch);
}

.mural-toolbar-divider {
  width: 1px;
  height: 1.1rem;
  margin-inline: 0.2rem;
  background: color-mix(in srgb, var(--mural-accent) 24%, var(--ayame-border));
}

.mural-ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.28rem 0.52rem;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--ayame-text-muted);
  font: inherit;
  font-size: 0.79rem;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}

.mural-ghost-btn:hover:not(:disabled),
.mural-ghost-btn:focus-visible:not(:disabled) {
  background: color-mix(in srgb, var(--mural-accent) 16%, transparent);
  color: var(--ayame-text);
}

.mural-pin-btn[aria-pressed='true'] {
  color: var(--mural-accent);
  background: color-mix(in srgb, var(--mural-accent) 16%, transparent);
}

.mural-ghost-btn--danger:hover:not(:disabled) {
  color: var(--ayame-error);
}

.mural-ghost-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.mural-save-status {
  color: var(--ayame-text-muted);
  font-size: 0.76rem;
  margin-right: 0.2rem;
}

.mural-done-btn {
  padding: 0.32rem 0.78rem;
  border: 1px solid color-mix(in srgb, var(--mural-accent) 32%, var(--ayame-border));
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--mural-accent) 18%, var(--ayame-surface));
  color: var(--ayame-text);
  font: inherit;
  font-size: 0.81rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease;
}

.mural-done-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--mural-accent) 28%, var(--ayame-surface));
}

.mural-done-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.mural-frame-view {
  display: grid;
  gap: 0.7rem;
  padding: 0.85rem 1.05rem 1.05rem;
}

.mural-frame-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.mural-frame-title {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ayame-text);
}
</style>
