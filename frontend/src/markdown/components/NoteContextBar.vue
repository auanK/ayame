<template>
  <div class="note-context-bar" data-testid="note-context-bar">
    <button
      v-if="vaultName || folderTrail.length > 0"
      type="button"
      class="note-breadcrumbs"
      data-testid="note-breadcrumbs"
      title="Reveal note in explorer"
      @click="emit('reveal-in-explorer')"
    >
      <span v-if="vaultName" class="note-crumb-seg">{{ vaultName }}</span>
      <ChevronRight :size="11" v-if="vaultName" class="note-crumb-sep" aria-hidden="true" />
      <template v-for="(seg, idx) in folderTrail" :key="`${idx}-${seg}`">
        <span class="note-crumb-seg">{{ seg }}</span>
        <ChevronRight :size="11" class="note-crumb-sep" aria-hidden="true" />
      </template>
      <span class="note-crumb-current">{{ noteStem }}</span>
    </button>
    <span v-else class="note-breadcrumbs note-breadcrumbs--static">
      <span class="note-crumb-current">{{ noteStem }}</span>
    </span>

    <div class="note-quick-tools">
      <button
        type="button"
        class="note-tool-btn"
        :class="{ 'note-tool-btn--active': propertiesVisible }"
        data-testid="note-properties-toggle"
        title="Cycle note properties view (Ctrl+;)"
        @click="emit('cycle-properties')"
      >
        <List :size="12" aria-hidden="true" />
        <span>Properties</span>
        <span v-if="propertyCount > 0" class="note-tool-count">{{ propertyCount }}</span>
      </button>
      <button
        type="button"
        class="note-tool-btn note-tool-btn--icon"
        :class="{ 'note-tool-btn--active': !readableLineLength }"
        data-testid="note-width-toggle"
        :title="readableLineLength ? 'Switch to full width' : 'Switch to readable width'"
        aria-label="Toggle readable line length"
        @click="emit('toggle-width')"
      >
        <MoveHorizontal :size="12" aria-hidden="true" />
      </button>
      <button
        v-if="vaultName"
        type="button"
        class="note-tool-btn note-tool-btn--icon"
        :class="{ 'note-tool-btn--bookmarked': bookmarked }"
        data-testid="note-bookmark-button"
        :aria-pressed="bookmarked ? 'true' : 'false'"
        :title="bookmarked ? 'Remove bookmark' : 'Bookmark note'"
        aria-label="Toggle bookmark"
        @click="emit('toggle-bookmark')"
      >
        <Star :size="12" :fill="bookmarked ? 'currentColor' : 'none'" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ChevronRight, List, MoveHorizontal, Star } from '@lucide/vue'
defineProps({
  vaultName: { type: String, default: '' },
  folderTrail: { type: Array, default: () => [] },
  noteStem: { type: String, default: '' },
  propertiesVisible: { type: Boolean, default: false },
  propertyCount: { type: Number, default: 0 },
  readableLineLength: { type: Boolean, default: true },
  bookmarked: { type: Boolean, default: false },
})

const emit = defineEmits(['reveal-in-explorer', 'cycle-properties', 'toggle-width', 'toggle-bookmark'])
</script>
