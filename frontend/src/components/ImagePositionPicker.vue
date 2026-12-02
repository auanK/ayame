<script setup>
import { LocateFixed } from '@lucide/vue'
import { computed, ref } from 'vue'

const props = defineProps({
  imageUrl: { type: String, required: true },
  positionX: { type: Number, default: 50 },
  positionY: { type: Number, default: 50 },
  aspectRatio: { type: String, default: '16 / 9' },
  targetRatio: { type: Number, default: 0 },
  previewHeight: { type: Number, default: 0 },
  tintColor: { type: String, default: '' },
  previewTitle: { type: String, default: '' },
  previewBody: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:positionX', 'update:positionY', 'change'])

const stageFrameRef = ref(null)
const dragging = ref(false)
const naturalRatio = ref(0)

const clampedX = computed(() => clampPercent(props.positionX))
const clampedY = computed(() => clampPercent(props.positionY))

const resolvedRatio = computed(() => {
  if (Number.isFinite(props.targetRatio) && props.targetRatio > 0) {
    return props.targetRatio
  }
  const parts = String(props.aspectRatio || '')
    .split('/')
    .map((p) => Number(p.trim()))
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[0] > 0 && parts[1] > 0) {
    return parts[0] / parts[1]
  }
  const single = Number(props.aspectRatio)
  return Number.isFinite(single) && single > 0 ? single : 16 / 9
})

const cropGeometry = computed(() => {
  const boxRatio = resolvedRatio.value
  const imgRatio = naturalRatio.value > 0 ? naturalRatio.value : boxRatio
  if (imgRatio > boxRatio + 0.005) {
    const visW = boxRatio / imgRatio
    return { visW, visH: 1, axis: 'horizontal' }
  }
  if (imgRatio < boxRatio - 0.005) {
    const visH = imgRatio / boxRatio
    return { visW: 1, visH, axis: 'vertical' }
  }
  return { visW: 1, visH: 1, axis: 'exact' }
})

const cropWindowStyle = computed(() => {
  const { visW, visH } = cropGeometry.value
  const left = (clampedX.value / 100) * (1 - visW) * 100
  const top = (clampedY.value / 100) * (1 - visH) * 100
  return {
    left: `${left}%`,
    top: `${top}%`,
    width: `${visW * 100}%`,
    height: `${visH * 100}%`,
  }
})

const previewCardStyle = computed(() => {
  const style = {}
  if (props.previewHeight > 0) {
    style.height = `${props.previewHeight}px`
  } else {
    style.aspectRatio = String(resolvedRatio.value)
  }
  if (props.tintColor) {
    style['--picker-tint'] = props.tintColor
  }
  return style
})

const hasPreviewCopy = computed(() => Boolean(props.previewTitle?.trim() || props.previewBody?.trim()))

function clampPercent(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return 50
  return Math.max(0, Math.min(100, Math.round(num)))
}

function updatePosition(x, y) {
  if (props.disabled) return
  const nextX = clampPercent(x)
  const nextY = clampPercent(y)
  emit('update:positionX', nextX)
  emit('update:positionY', nextY)
  emit('change', { x: nextX, y: nextY })
}

function handleImageLoad(event) {
  const img = event?.target
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    naturalRatio.value = img.naturalWidth / img.naturalHeight
  }
}

function axisPercentFromPointer(ratio, visibleFraction) {
  const clamped = Math.max(0, Math.min(1, ratio))
  if (visibleFraction >= 0.995) {
    return clamped * 100
  }
  const minCenter = visibleFraction / 2
  const span = 1 - visibleFraction
  return ((Math.max(minCenter, Math.min(1 - minCenter, clamped)) - minCenter) / span) * 100
}

function applyPointerPosition(event) {
  const el = stageFrameRef.value
  if (!el || props.disabled) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const relX = (event.clientX - rect.left) / rect.width
  const relY = (event.clientY - rect.top) / rect.height
  const { visW, visH } = cropGeometry.value
  updatePosition(
    axisPercentFromPointer(relX, visW),
    axisPercentFromPointer(relY, visH),
  )
}

function handlePointerDown(event) {
  if (props.disabled || event.button !== 0) return
  dragging.value = true
  stageFrameRef.value?.setPointerCapture?.(event.pointerId)
  applyPointerPosition(event)
}

function handlePointerMove(event) {
  if (!dragging.value) return
  applyPointerPosition(event)
}

function handlePointerUp(event) {
  if (!dragging.value) return
  dragging.value = false
  if (stageFrameRef.value?.hasPointerCapture?.(event.pointerId)) {
    stageFrameRef.value.releasePointerCapture(event.pointerId)
  }
}

function handleKeydown(event) {
  if (props.disabled) return
  const step = event.shiftKey ? 12 : 5
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    updatePosition(clampedX.value - step, clampedY.value)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    updatePosition(clampedX.value + step, clampedY.value)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    updatePosition(clampedX.value, clampedY.value - step)
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    updatePosition(clampedX.value, clampedY.value + step)
  } else if (event.key === '0') {
    event.preventDefault()
    updatePosition(50, 50)
  }
}
</script>

<template>
  <div class="image-position-picker" :class="{ 'is-disabled': disabled }">
    <div class="picker-stage-outer">
      <div
        ref="stageFrameRef"
        data-testid="image-position-picker"
        class="picker-stage-frame"
        :class="{ 'is-dragging': dragging }"
        role="slider"
        tabindex="0"
        aria-label="Image crop framing"
        :aria-valuetext="`${clampedX}% horizontal, ${clampedY}% vertical`"
        @pointerdown="handlePointerDown"
        @pointermove="handlePointerMove"
        @pointerup="handlePointerUp"
        @pointercancel="handlePointerUp"
        @keydown="handleKeydown"
      >
        <img
          :src="imageUrl"
          alt="Full image crop area"
          class="picker-stage-img"
          draggable="false"
          decoding="async"
          @load="handleImageLoad"
        />
        <div
          class="picker-crop-window"
          :style="cropWindowStyle"
          aria-hidden="true"
        >
          <span class="picker-crop-crosshair" />
        </div>
      </div>
    </div>

    <div class="picker-preview-wrap">
      <div class="picker-preview-header">
        <span class="picker-preview-label">
          {{ previewHeight > 0 ? 'Banner preview' : 'Card preview' }} · {{ clampedX }}% {{ clampedY }}%
        </span>
        <button
          type="button"
          class="picker-reset-btn"
          data-testid="image-position-center"
          :disabled="disabled || (clampedX === 50 && clampedY === 50)"
          @click="updatePosition(50, 50)"
        >
          <LocateFixed :size="14" aria-hidden="true" />
          Center
        </button>
      </div>

      <div
        class="picker-preview-card"
        :class="{ 'picker-preview-card--tinted': Boolean(tintColor) }"
        :style="previewCardStyle"
      >
        <img
          :src="imageUrl"
          alt=""
          class="picker-preview-img"
          :style="{ objectPosition: `${clampedX}% ${clampedY}%` }"
          draggable="false"
          decoding="async"
        />
        <div v-if="tintColor" class="picker-preview-scrim" aria-hidden="true" />
        <div v-if="hasPreviewCopy" class="picker-preview-copy">
          <div v-if="previewTitle" class="picker-preview-title">{{ previewTitle }}</div>
          <div v-if="previewBody" class="picker-preview-body">{{ previewBody }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.image-position-picker {
  display: grid;
  gap: 0.65rem;
}

.image-position-picker.is-disabled {
  opacity: 0.55;
  pointer-events: none;
}

.picker-stage-outer {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 0.45rem;
  border-radius: var(--radius-xs);
  border: 1px solid var(--ayame-border);
  background: var(--ayame-surface-inset, #0c0d14);
}

.picker-stage-frame {
  position: relative;
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  border-radius: 3px;
  cursor: grab;
  user-select: none;
  touch-action: none;
  outline: none;
}

.picker-stage-frame:focus-visible {
  outline: 2px solid var(--ayame-accent);
  outline-offset: 2px;
}

.picker-stage-frame.is-dragging {
  cursor: grabbing;
}

.picker-stage-img {
  display: block;
  max-width: 100%;
  max-height: 220px;
  width: auto;
  height: auto;
  pointer-events: none;
}

.picker-crop-window {
  position: absolute;
  box-shadow: 0 0 0 9999px rgba(8, 9, 14, 0.64);
  border: 2px solid color-mix(in srgb, var(--ayame-accent, #a78bfa) 82%, #ffffff);
  border-radius: 3px;
  pointer-events: none;
  transition: border-color 120ms ease;
}

.picker-crop-crosshair {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 14px;
  height: 14px;
  transform: translate(-50%, -50%);
  border-radius: 999px;
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5);
  opacity: 0.72;
}

.picker-preview-wrap {
  display: grid;
  gap: 0.35rem;
}

.picker-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.74rem;
  color: var(--ayame-text-muted);
}

.picker-preview-label {
  font-variant-numeric: tabular-nums;
}

.picker-reset-btn {
  padding: 0.14rem 0.5rem;
  font: inherit;
  font-size: 0.72rem;
  color: var(--ayame-text);
  background: transparent;
  border: 1px solid var(--ayame-border);
  border-radius: var(--radius-xs);
  cursor: pointer;
}

.picker-reset-btn:hover:not(:disabled) {
  border-color: var(--ayame-accent);
  color: var(--ayame-accent);
}

.picker-reset-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.picker-preview-card {
  position: relative;
  width: 100%;
  max-width: 280px;
  margin-inline: auto;
  overflow: hidden;
  border-radius: var(--radius-xs);
  border: 1px solid var(--ayame-border);
  background: var(--ayame-surface-inset, #0c0d14);
}

.picker-preview-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}

.picker-preview-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--picker-tint, var(--ayame-accent)) 22%, rgba(11, 13, 20, 0.42)),
    color-mix(in srgb, var(--picker-tint, var(--ayame-accent)) 14%, rgba(11, 13, 20, 0.68))
  );
  pointer-events: none;
}

.picker-preview-copy {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 0.25rem;
  padding: 0.72rem 0.82rem;
  color: #f3f5fa;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  pointer-events: none;
}

.picker-preview-title {
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.picker-preview-body {
  font-size: 0.76rem;
  line-height: 1.38;
  color: rgba(238, 242, 250, 0.9);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
}
</style>
