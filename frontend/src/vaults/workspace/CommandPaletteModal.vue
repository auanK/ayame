<template>
  <BaseModal
    title="Command palette"
    subtitle="Search commands or notes"
    aria-label="Command palette"
    test-id="command-palette-modal"
    :close-on-esc="false"
    @close="emit('close')"
  >
    <input
      ref="inputRef"
      :value="query"
      type="text"
      class="explorer-create-input"
      data-testid="command-palette-input"
      placeholder="Type a command or note name…"
      autofocus
      @input="emit('update:query', $event.target.value)"
      @keydown="emit('keydown', $event)"
    />
    <div class="trash-list">
      <button
        v-for="(cmd, idx) in items"
        :key="cmd.id"
        type="button"
        class="panel-list-item"
        :class="{ 'panel-list-item--active': idx === activeIndex }"
        @click="emit('run', cmd)"
      >
        <span class="panel-item-title">
          <component :is="commandIcons[cmd.id] || FileText" :size="14" aria-hidden="true" />
          {{ cmd.label }}
        </span>
      </button>
    </div>
  </BaseModal>
</template>

<script setup>
import {
  ArrowLeft, ArrowRight, CalendarDays, FilePlus, FileText, FolderOpen, FolderPlus, List, LocateFixed,
  LogOut, MoveHorizontal, Network, PanelLeft, PanelRight, RefreshCw, Search, Settings, Trash2,
} from '@lucide/vue'
import { onMounted, ref } from 'vue'
import BaseModal from '../../components/BaseModal.vue'

const commandIcons = {
  'quick-switcher': Search,
  'daily-note': CalendarDays,
  'new-note': FilePlus,
  'new-folder': FolderPlus,
  'toggle-explorer': PanelLeft,
  'toggle-right-panel': PanelRight,
  'open-graph': Network,
  'toggle-properties': List,
  'toggle-readable-line': MoveHorizontal,
  'reveal-active': LocateFixed,
  'open-trash': Trash2,
  'vault-settings': Settings,
  'refresh': RefreshCw,
  'switch-vault': FolderOpen,
  'nav-back': ArrowLeft,
  'nav-forward': ArrowRight,
  'logout': LogOut,
}

defineProps({
  query: { type: String, default: '' },
  items: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: 0 },
})

const emit = defineEmits(['close', 'update:query', 'keydown', 'run'])

const inputRef = ref(null)

const focusInput = () => {
  inputRef.value?.focus?.()
}

onMounted(() => {
  focusInput()
})

defineExpose({ focusInput })
</script>
