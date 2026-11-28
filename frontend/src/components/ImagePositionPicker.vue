<template>
  <div class="image-picker-wrap">
    <div
      ref="frameEl"
      class="image-picker-frame"
      :class="{ 'image-picker-frame--disabled': disabled }"
      :style="{ aspectRatio }"
      data-testid="image-position-picker"
      tabindex="0"
      role="application"
      aria-label="Adjust visible image crop"
      @pointerdown="startDrag"
      @keydown="handleKeydown"
    >
      <img
        class="image-picker-img"
        :src="imageUrl"
        alt=""
        :style="{ objectPosition: `${positionX}% ${positionY}%` }"
        draggable="false"
      />
      <div
        v-if="tintColor"
        class="image-picker-scrim"
        :style="{ '--picker-tint': tintColor }"
        aria-hidden="true"
      />
      <span class="image-picker-guide" aria-hidden="true" />
    </div>

    <div class="image-picker-meta">
      <span class="image-picker-hint">Drag image to frame · {{ positionX }}% · {{ positionY }}%</span>
      <button
        type="button"
        class="btn btn-secondary btn-compact"
        data-testid="image-position-center"
        :disabled="disabled || (positionX === 50 && positionY === 50)"
        @click="applyPosition(50, 50)"
      >
        Center
      </button>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  imageUrl: { type: String, required: true },
  positionX: { type: Number, default: 50 },
  positionY: { type: Number, default: 50 },
  aspectRatio: { type: String, default: '16 / 9' },
  tintColor: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:positionX', 'update:positionY', 'change'])

const frameEl = ref(null)
let drag = null

const clampPercent = (val) => Math.max(0, Math.min(100, Math.round(val)))

const applyPosition = (x, y) => {
  const nextX = clampPercent(x)
  const nextY = clampPercent(y)
  emit('update:positionX', nextX)
  emit('update:positionY', nextY)
  emit('change', { x: nextX, y: nextY })
}

const startDrag = (event) => {
  if (props.disabled || event.button !== 0 || event.isPrimary === false) return
  event.preventDefault()
  try {
    frameEl.value?.setPointerCapture?.(event.pointerId)
  } catch {}
  const rect = frameEl.value?.getBoundingClientRect()
  drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    origX: props.positionX,
    origY: props.positionY,
    width: Math.max(120, rect?.width || 300),
    height: Math.max(64, rect?.height || 120),
  }
}

const onPointerMove = (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return
  event.preventDefault()
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  // Dragging image right reveals left side (smaller %), dragging down reveals top side (smaller %)
  const nextX = drag.origX - (dx / drag.width) * 100
  const nextY = drag.origY - (dy / drag.height) * 100
  applyPosition(nextX, nextY)
}

const onPointerEnd = (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return
  drag = null
}

const handleKeydown = (event) => {
  if (props.disabled) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    applyPosition(props.positionX - 5, props.positionY)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    applyPosition(props.positionX + 5, props.positionY)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    applyPosition(props.positionX, props.positionY - 5)
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    applyPosition(props.positionX, props.positionY + 5)
  } else if (event.key === '0') {
    event.preventDefault()
    applyPosition(50, 50)
  }
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerEnd)
  window.addEventListener('pointercancel', onPointerEnd)
})

onBeforeUnmount(() => {
  drag = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerEnd)
  window.removeEventListener('pointercancel', onPointerEnd)
})
</script>

<style scoped>
.image-picker-wrap {
  display: grid;
  gap: 0.45rem;
}

.image-picker-frame {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: var(--radius-sm);
  border: 1px solid var(--ayame-border);
  background: var(--ayame-background);
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.image-picker-frame:active {
  cursor: grabbing;
}

.image-picker-frame--disabled {
  opacity: 0.6;
  cursor: default;
  pointer-events: none;
}

.image-picker-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}

.image-picker-scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: color-mix(in srgb, color-mix(in srgb, var(--picker-tint) 30%, var(--ayame-surface)) 76%, transparent);
}

.image-picker-guide {
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}

.image-picker-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.image-picker-hint {
  font-size: 0.76rem;
  color: var(--ayame-text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
