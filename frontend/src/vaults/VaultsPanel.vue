<template>
  <section
    class="vaults-panel"
    :class="{ 'vaults-panel--dragging': isPointerDragging }"
    data-testid="vaults-panel"
    aria-labelledby="vaults-heading"
    :aria-busy="Boolean(operation)"
  >
    <datalist id="vault-categories-list">
      <option v-for="cat in existingCategories" :key="cat" :value="cat" />
    </datalist>

    <input
      ref="coverFileInputRef"
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      class="sr-only-input"
      data-testid="cover-file-input"
      @change="handleCoverFileSelected"
    />

    <header class="vaults-panel-header">
      <VaultsToolbar
        v-model:search-query="searchQuery"
        v-model:view-mode="viewMode"
        v-model:sort-mode="sortMode"
        v-model:selected-category="selectedCategory"
        :selected-tag="selectedTag"
        :total-count="hasLoaded ? vaults.length : 0"
        :pinned-count="pinnedCount"
        :uncategorized-count="uncategorizedCount"
        :category-counts="categoryCounts"
        :all-vault-tags="allVaultTags"
        @toggle-tag="toggleTagFilter"
        @clear-tag="selectedTag = ''"
      >
        <template #title>
          <div class="vaults-panel-title-block">
            <h2 id="vaults-heading">Vaults</h2>
            <p class="status-message">
              <template v-if="hasLoaded && vaults.length > 0">
                <span class="sr-only">Your vaults · </span>
                <span class="vaults-summary">
                  {{ vaults.length }} {{ vaults.length === 1 ? 'vault' : 'vaults' }} · {{ totalNotesCount }} {{ totalNotesCount === 1 ? 'note' : 'notes' }}
                </span>
              </template>
              <template v-else>Your vaults</template>
            </p>
          </div>
        </template>
        <template #actions>
          <div class="vaults-header-actions">
            <button
              type="button"
              class="btn btn-secondary btn-compact"
              :disabled="Boolean(operation)"
              @click="openVaultTrash"
            >
              <Trash2 :size="14" aria-hidden="true" />
              Vault trash
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-compact"
              data-testid="refresh-vaults-button"
              :disabled="Boolean(operation)"
              @click="refreshVaults"
            >
              <RefreshCw :size="14" aria-hidden="true" />
              {{ operation === 'refreshing' ? 'Refreshing...' : 'Refresh' }}
            </button>
            <button
              v-if="hasLoaded && supportsCreateVault"
              type="button"
              class="btn btn-primary btn-compact"
              data-testid="new-vault-button"
              :disabled="Boolean(operation)"
              @click="toggleCreateForm"
            >
              <FolderPlus :size="14" aria-hidden="true" />
              New vault
            </button>
          </div>
        </template>
      </VaultsToolbar>
    </header>

    <div class="vaults-panel-content">
      <p v-if="errorMessage" class="error-message" role="alert" aria-live="polite">
        {{ errorMessage }}
      </p>

      <p v-if="operation === 'loading' || (!hasLoaded && !errorMessage)" class="status-message" role="status" aria-busy="true">
        Loading vaults...
      </p>
      <p v-if="operation === 'refreshing'" class="status-message" role="status" aria-busy="true">
        Refreshing vaults...
      </p>

      <div v-if="hasLoaded && vaults.length === 0" class="vaults-empty-state">
            <h3>No vaults found.</h3>
            <p>Add a folder to Ayame's configured vaults directory, then refresh.</p>
          </div>

          <template v-else-if="hasLoaded">
            <div v-if="filteredVaults.length === 0" class="vaults-empty-state" data-testid="vaults-filter-empty">
              <h3>No matching vaults.</h3>
              <p>Try clearing your search or category filter.</p>
            </div>

            <div
              v-else
              ref="vaultsDragContainerRef"
              class="vaults-drag-region"
              @pointerdown="startPointerDrag"
              @click.capture="suppressDragClick"
            >
              <!-- Category Grouped View -->
              <div v-if="viewMode === 'categories'" class="vault-category-groups">
                <form
                  v-if="!needsRefresh && hasApi('updateVault')"
                  class="vault-category-creator"
                  data-testid="add-category-bucket-form"
                  @submit.prevent="addCustomCategoryBucket"
                >
                  <input
                    v-model="newCategoryName"
                    type="text"
                    maxlength="60"
                    class="form-input vaults-category-creator-input"
                    data-testid="add-category-bucket-input"
                    placeholder="New category drop zone…"
                    aria-label="New category name"
                    :disabled="Boolean(operation)"
                  />
                  <button
                    type="submit"
                    class="btn btn-secondary btn-compact"
                    data-testid="add-category-bucket-submit"
                    :disabled="Boolean(operation) || !newCategoryName.trim()"
                  >
                    <Plus :size="14" aria-hidden="true" />
                    Add category
                  </button>
                </form>

                <VaultCategoryGroup
                  v-for="group in categorizedGroups"
                  :key="group.key"
                  :group="group"
                  :is-drop-target="dragOverCategory === group.key || pointerDragTarget?.category === group.key"
                  :dragging-directory="draggingDirectory"
                  :drag-over-directory="dragOverDirectory"
                  :pointer-drag="pointerDrag"
                  :pointer-drag-target="pointerDragTarget"
                  :dragged-card-style="draggedCardStyle"
                  :needs-refresh="needsRefresh"
                  :operation="operation"
                  :selected-tag="selectedTag"
                  :cover-url-for="coverThumbnailUrlFor"
                  :banner-style-for="bannerStyleFor"
                  :format-relative-time="formatRelativeTime"
                  @drag-over="handleCategoryDragOver"
                  @drag-leave="handleCategoryDragLeave"
                  @drop-category="handleCategoryDrop"
                  @open="emit('open', $event)"
                  @open-card="openVaultFromCard"
                  @edit="startEdit"
                  @reset="resetVault"
                  @trash="vaultToTrash = $event"
                  @toggle-pin="togglePin"
                  @upload-cover="triggerCoverInput"
                  @toggle-tag="toggleTagFilter"
                  @card-drag-start="handleCardDragStart"
                  @card-drag-over="handleCardDragOver"
                  @card-drag-leave="handleCardDragLeave"
                  @card-drop="handleCardDrop"
                  @card-drag-end="clearCardDrag"
                />
              </div>

              <!-- Cards Grid or Compact List View -->
              <ul
                v-else
                :class="viewMode === 'compact' ? 'vault-list' : 'vault-grid'"
                aria-label="Vaults"
              >
                <template v-for="entry in displayFlatItems" :key="entry.key">
                  <li
                    v-if="entry.type === 'placeholder'"
                    class="vault-placeholder"
                    data-testid="vault-placeholder"
                    :style="{ height: `${pointerDrag.height}px` }"
                    aria-hidden="true"
                  />
                  <VaultCard
                    v-else
                    :vault="entry.vault"
                    :compact="viewMode === 'compact'"
                    :dragging="draggingDirectory === entry.vault.directory"
                    :pointer-dragging="pointerDrag?.directory === entry.vault.directory"
                    :pointer-drag-style="draggedCardStyle(entry.vault.directory)"
                    :drop-target="dragOverDirectory === entry.vault.directory && draggingDirectory !== entry.vault.directory"
                    :needs-refresh="needsRefresh"
                    :operation="operation"
                    :selected-tag="selectedTag"
                    :cover-url="coverThumbnailUrlFor(entry.vault)"
                    :banner-style="bannerStyleFor(entry.vault)"
                    :formatted-time="formatRelativeTime(entry.vault.lastModifiedAt)"
                    @open="emit('open', $event)"
                    @open-card="openVaultFromCard"
                    @edit="startEdit"
                    @reset="resetVault"
                    @trash="vaultToTrash = $event"
                    @toggle-pin="togglePin"
                    @upload-cover="triggerCoverInput"
                    @toggle-tag="toggleTagFilter"
                    @drag-start="handleCardDragStart"
                    @drag-over="handleCardDragOver"
                    @drag-leave="handleCardDragLeave"
                    @drop-card="handleCardDrop"
                    @drag-end="clearCardDrag"
                  />
                </template>
              </ul>
            </div>
          </template>

      <div
        v-if="$slots.mural || $slots.scratchpad"
        class="vaults-mural-section"
        :class="{ 'vaults-mural-section--with-scratchpad': Boolean($slots.scratchpad) }"
      >
        <div class="vaults-mural-main">
          <slot name="mural" />
        </div>
        <aside v-if="$slots.scratchpad" class="vaults-mural-scratchpad" aria-label="Quick scratchpad">
          <slot name="scratchpad" />
        </aside>
      </div>
    </div>

    <BaseModal
      v-if="coverCrop"
      title="Frame cover image"
      :subtitle="coverCrop.vault.name"
      title-id="cover-frame-title"
      test-id="cover-frame-modal"
      :close-disabled="Boolean(operation)"
      @close="cancelCoverCrop"
    >
      <ImagePositionPicker
        v-model:position-x="coverCrop.posX"
        v-model:position-y="coverCrop.posY"
        :image-url="coverCrop.previewUrl"
        :target-ratio="4.2"
        :preview-height="68"
        :disabled="Boolean(operation)"
      />
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="Boolean(operation)" @click="cancelCoverCrop">
          <X :size="14" aria-hidden="true" />
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-primary"
          data-testid="confirm-cover-frame"
          :disabled="Boolean(operation)"
          @click="confirmCoverCrop"
        >
          <Save :size="14" aria-hidden="true" />
          {{ operation === 'uploading' ? 'Uploading...' : 'Save cover' }}
        </button>
      </template>
    </BaseModal>

    <VaultFormModal
      v-if="showCreateForm"
      mode="create"
      :draft="createDraft"
      :operation="operation"
      :error-message="createError"
      @close="cancelCreateForm"
      @submit="submitCreateVault"
    />

    <VaultFormModal
      v-if="editingVault"
      mode="edit"
      :draft="editDraft"
      :vault="editingVault"
      :cover-url="coverUrlFor(editingVault)"
      :operation="operation"
      :error-message="editError"
      @close="cancelEdit"
      @submit="saveVault(editingVault)"
      @upload-cover="triggerCoverInput"
      @remove-cover="removeCover"
    />
    <ConfirmModal
      v-if="vaultToTrash"
      title="Move vault to trash?"
      :message="`Move “${vaultToTrash.name}” and all its notes to the vault trash? You can restore it there.`"
      confirm-label="Move to trash"
      confirm-test-id="confirm-trash-vault"
      :disabled="Boolean(operation)"
      @cancel="vaultToTrash = null"
      @confirm="trashVault"
    />
    <BaseModal
      v-if="showVaultTrash"
      title="Vault trash"
      title-id="vault-trash-title"
      test-id="vault-trash"
      :close-disabled="Boolean(operation)"
      @close="closeVaultTrash"
    >
      <p v-if="vaultTrashError" class="error-message" role="alert">{{ vaultTrashError }}</p>
      <div v-if="confirmDeleteTrashed" class="vault-trash-confirm" role="alert">
        <span v-if="confirmDeleteTrashed === 'all'">
          Permanently delete all {{ trashedVaults.length }} trashed {{ trashedVaults.length === 1 ? 'vault' : 'vaults' }} and all their notes? This cannot be undone.
        </span>
        <span v-else>
          Permanently delete “{{ confirmDeleteTrashed.directory }}” and all its notes? This cannot be undone.
        </span>
        <div class="vault-trash-confirm-actions">
          <button
            type="button"
            class="btn btn-secondary btn-compact"
            :disabled="Boolean(operation)"
            @click="confirmDeleteTrashed = null"
          >
            <X :size="14" aria-hidden="true" />
            Cancel
          </button>
          <button
            v-if="confirmDeleteTrashed === 'all'"
            type="button"
            class="btn btn-danger btn-compact"
            data-testid="confirm-empty-vault-trash"
            :disabled="Boolean(operation)"
            @click="emptyAllVaultTrash"
          >
            <Trash2 :size="14" aria-hidden="true" />
            Confirm empty trash
          </button>
          <button
            v-else
            type="button"
            class="btn btn-danger btn-compact"
            data-testid="confirm-delete-trashed-vault"
            :disabled="Boolean(operation)"
            @click="deleteTrashedVaultForever(confirmDeleteTrashed)"
          >
            <Trash2 :size="14" aria-hidden="true" />
            Confirm deletion
          </button>
        </div>
      </div>
      <p v-if="operation === 'loading-trash'" class="status-message" role="status">Loading trash…</p>
      <p v-else-if="!trashedVaults.length && !vaultTrashError" class="status-message">The vault trash is empty.</p>
      <ul v-if="trashedVaults.length" class="trashed-vaults">
        <li v-for="item in trashedVaults" :key="item.id">
          <span>{{ item.directory }}</span>
          <div class="trashed-vault-actions">
            <button
              type="button"
              class="btn btn-secondary btn-compact"
              data-testid="restore-trashed-vault-button"
              :disabled="Boolean(operation)"
              @click="restoreVault(item)"
            >
              <RotateCcw :size="14" aria-hidden="true" />
              Restore
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-compact btn-danger"
              data-testid="delete-trashed-vault-button"
              :disabled="Boolean(operation)"
              @click="confirmDeleteTrashed = item"
            >
              <Trash2 :size="14" aria-hidden="true" />
              Delete permanently
            </button>
          </div>
        </li>
      </ul>
      <template v-if="trashedVaults.length" #footer>
        <button
          type="button"
          class="btn btn-secondary btn-compact btn-danger"
          data-testid="empty-vault-trash-button"
          :disabled="Boolean(operation) || confirmDeleteTrashed === 'all'"
          @click="confirmDeleteTrashed = 'all'"
        >
          <Trash2 :size="14" aria-hidden="true" />
          Empty trash
        </button>
      </template>
    </BaseModal>
  </section>
</template>

<script setup>
import { FolderPlus, Plus, RefreshCw, RotateCcw, Save, Trash2, X } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as api from './api.js'
import BaseModal from '../components/BaseModal.vue'
import ConfirmModal from '../components/ConfirmModal.vue'
import ImagePositionPicker from '../components/ImagePositionPicker.vue'
import VaultsToolbar from './hub/VaultsToolbar.vue'
import VaultCard from './hub/VaultCard.vue'
import VaultCategoryGroup from './hub/VaultCategoryGroup.vue'
import VaultFormModal from './hub/VaultFormModal.vue'
import { useVaultPointerDrag } from './hub/useVaultPointerDrag.js'

const props = defineProps({
  initialVaults: {
    type: Array,
    default: null,
  },
  refreshInitialVaults: { type: Boolean, default: false },
})

const emit = defineEmits(['unauthorized', 'open', 'loaded'])

const vaults = ref([])
const hasLoaded = ref(false)
const operation = ref('')
let operationGeneration = 0
watch(operation, () => { operationGeneration++ }, { flush: 'sync' })
const errorMessage = ref('')
const editError = ref('')
const editingDirectory = ref(null)
const editingWasRegistered = ref(false)
const needsRefresh = ref(false)
const vaultToTrash = ref(null)
const showVaultTrash = ref(false)
const trashedVaults = ref([])
const vaultTrashError = ref('')
const confirmDeleteTrashed = ref(null)

const editDraft = ref({
  name: '',
  category: '',
  description: '',
  tags: [],
  accentColor: '',
  coverPositionX: 50,
  coverPositionY: 50,
})
const coverCrop = ref(null)

const showCreateForm = ref(false)
const createDraft = ref({
  name: '',
  directory: '',
  category: '',
  description: '',
  tags: [],
  accentColor: '#a99aca',
  createWelcomeNote: true,
})
const createError = ref('')

const searchQuery = ref('')
const selectedCategory = ref('all')
const selectedTag = ref('')
const viewMode = ref('cards') // 'cards' | 'categories' | 'compact'
const sortMode = ref('manual') // 'manual' | 'name' | 'recent' | 'notes'
const customCategoryBuckets = ref([])
const newCategoryName = ref('')

const draggingDirectory = ref(null)
const dragOverDirectory = ref(null)
const dragOverCategory = ref(null)
const vaultsDragContainerRef = ref(null)

const coverFileInputRef = ref(null)
const coverTargetVault = ref(null)

let mounted = true

const hasApi = (name) => name in api && typeof api[name] === 'function'

const supportsCreateVault = computed(() => hasApi('createVault'))

const editingVault = computed(() => {
  if (!editingDirectory.value) return null
  return vaults.value.find((v) => v.directory === editingDirectory.value) || null
})

const totalNotesCount = computed(() =>
  vaults.value.reduce((sum, v) => sum + (typeof v.noteCount === 'number' ? v.noteCount : 0), 0)
)

const pinnedCount = computed(() => vaults.value.filter((v) => v.pinned).length)

const existingCategories = computed(() => {
  const set = new Set()
  for (const v of vaults.value) {
    if (v.category) set.add(v.category)
  }
  for (const bucket of customCategoryBuckets.value) {
    if (bucket) set.add(bucket)
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
})

const categoryCounts = computed(() => {
  const map = new Map()
  for (const v of vaults.value) {
    if (!v.category) continue
    map.set(v.category, (map.get(v.category) || 0) + 1)
  }
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
})

const uncategorizedCount = computed(() => vaults.value.filter((v) => !v.category).length)

const allVaultTags = computed(() => {
  const map = new Map()
  for (const v of vaults.value) {
    for (const rawTag of v.tags || []) {
      const lower = rawTag.toLowerCase()
      if (!map.has(lower)) {
        map.set(lower, { tag: rawTag, count: 0 })
      }
      map.get(lower).count += 1
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' })
  )
})

const sortedVaults = computed(() => {
  const list = [...vaults.value]
  if (sortMode.value !== 'manual') {
    list.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1
      }
      if (sortMode.value === 'name') {
        return (
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
          a.directory.localeCompare(b.directory)
        )
      }
      if (sortMode.value === 'recent') {
        return (b.lastModifiedAt || 0) - (a.lastModifiedAt || 0)
      }
      if (sortMode.value === 'notes') {
        return (b.noteCount || 0) - (a.noteCount || 0)
      }
      return 0
    })
  }
  return list
})

const filteredVaults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const activeTagLower = selectedTag.value.trim().toLowerCase()

  return sortedVaults.value.filter((v) => {
    if (selectedCategory.value === 'pinned' && !v.pinned) return false
    if (selectedCategory.value === '__uncategorized__' && v.category) return false
    if (
      selectedCategory.value !== 'all' &&
      selectedCategory.value !== 'pinned' &&
      selectedCategory.value !== '__uncategorized__' &&
      v.category !== selectedCategory.value
    ) {
      return false
    }

    if (activeTagLower) {
      const tags = (v.tags || []).map((t) => t.toLowerCase())
      if (!tags.includes(activeTagLower)) return false
    }

    if (q) {
      const cleanQ = q.startsWith('#') ? q.slice(1) : q
      const matchesName = v.name.toLowerCase().includes(q)
      const matchesDir = v.directory.toLowerCase().includes(q)
      const matchesDesc = (v.description || '').toLowerCase().includes(q)
      const matchesCat = (v.category || '').toLowerCase().includes(q)
      const matchesTag = (v.tags || []).some((t) => t.toLowerCase().includes(cleanQ))
      if (!matchesName && !matchesDir && !matchesDesc && !matchesCat && !matchesTag) {
        return false
      }
    }

    return true
  })
})

const categorizedGroups = computed(() => {
  const map = new Map()
  if (!searchQuery.value.trim() && !selectedTag.value.trim() && selectedCategory.value === 'all') {
    for (const rawCat of customCategoryBuckets.value) {
      const clean = String(rawCat || '').trim()
      if (!clean || map.has(clean)) continue
      map.set(clean, {
        key: clean,
        label: clean,
        items: [],
      })
    }
  }
  for (const v of filteredVaults.value) {
    const key = v.category || '__uncategorized__'
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: v.category || 'Uncategorized',
        items: [],
      })
    }
    map.get(key).items.push(v)
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.key === '__uncategorized__') return 1
    if (b.key === '__uncategorized__') return -1
    return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
  })
})

const addCustomCategoryBucket = () => {
  const clean = newCategoryName.value.trim()
  if (!clean || /[\x00-\x1f\x7f]/.test(clean) || clean.length > 60) return
  if (!customCategoryBuckets.value.some((c) => c.toLowerCase() === clean.toLowerCase())) {
    customCategoryBuckets.value = [...customCategoryBuckets.value, clean]
  }
  newCategoryName.value = ''
}

const coverUrlFor = (vault, options) => {
  if (!vault?.hasCover) return ''
  return api.getVaultCoverUrl(vault.directory, vault.coverUpdatedAt, options)
}

const coverThumbnailUrlFor = (vault) => coverUrlFor(vault, { thumbnail: true })

const bannerStyleFor = (vault) => {
  if (!vault || vault.hasCover || !vault.accentColor) return undefined
  const color = String(vault.accentColor).trim()
  if (!color) return undefined
  return {
    backgroundColor: `color-mix(in srgb, ${color} 22%, var(--workspace-editor))`,
  }
}

const formatRelativeTime = (ms) => {
  if (!ms || typeof ms !== 'number') return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (diffSec < 60) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 30) return `${diffDays}d ago`
  return new Date(ms).toLocaleDateString()
}

const openVaultFromCard = (vault) => {
  if (needsRefresh.value || operation.value) return
  emit('open', vault)
}

const showUnauthorized = () => {
  if (mounted) {
    emit('unauthorized')
  }
}

const loadCurrentVaults = async (isCurrent = () => mounted) => {
  try {
    const result = await api.getVaults()
    if (!isCurrent()) {
      return false
    }
    vaults.value = result.vaults
    hasLoaded.value = true
    needsRefresh.value = false
    emit('loaded', result.vaults)
    if (editingDirectory.value) {
      const target = result.vaults.find((vault) => vault.directory === editingDirectory.value)
      const stillValid = Boolean(target) && (editingWasRegistered.value || !target.registered)
      if (!stillValid) {
        editingDirectory.value = null
        editDraft.value = { name: '', category: '', description: '', tags: [], accentColor: '', coverPositionX: 50, coverPositionY: 50 }
        editError.value = ''
      }
    }
    return true
  } catch (error) {
    if (!isCurrent()) {
      return false
    }
    if (error.code === 'UNAUTHORIZED') {
      showUnauthorized()
      return null
    }
    return false
  }
}

const refreshVaults = async () => {
  if (operation.value) {
    return
  }

  const hadLoaded = hasLoaded.value
  operation.value = hadLoaded ? 'refreshing' : 'loading'
  errorMessage.value = ''

  try {
    const loaded = await loadCurrentVaults()
    if (mounted && loaded === false && errorMessage.value === '') {
      errorMessage.value = hadLoaded
        ? 'Could not refresh vaults. Try again.'
        : 'Could not load vaults. Try again.'
    }
  } finally {
    if (mounted) {
      operation.value = ''
    }
  }
}

const toggleTagFilter = (tag) => {
  if (selectedTag.value.toLowerCase() === tag.toLowerCase()) {
    selectedTag.value = ''
  } else {
    selectedTag.value = tag
  }
}

const toggleCreateForm = () => {
  if (operation.value) return
  showCreateForm.value = !showCreateForm.value
  createError.value = ''
}

const cancelCreateForm = () => {
  if (operation.value) return
  showCreateForm.value = false
  createError.value = ''
}

const submitCreateVault = async () => {
  if (operation.value || !hasApi('createVault')) return

  operation.value = 'creating'
  createError.value = ''
  errorMessage.value = ''

  try {
    const payload = {
      name: createDraft.value.name,
      category: createDraft.value.category,
      tags: [...createDraft.value.tags],
      description: createDraft.value.description,
      accentColor: createDraft.value.accentColor,
      createWelcomeNote: createDraft.value.createWelcomeNote,
    }
    if (createDraft.value.directory.trim()) {
      payload.directory = createDraft.value.directory.trim()
    }
    await api.createVault(payload)
    if (!mounted) return
    showCreateForm.value = false
    createDraft.value = {
      name: '',
      directory: '',
      category: '',
      description: '',
      tags: [],
      accentColor: '#a99aca',
      createWelcomeNote: true,
    }
    await refreshAfterMutation('Vault was created, but the list could not be refreshed. Refresh to see the latest state.')
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') {
      showUnauthorized()
    } else if (error.code === 'VAULT_ALREADY_EXISTS') {
      createError.value = 'A vault folder with that directory name already exists.'
    } else if (error.code === 'INVALID_VAULT_NAME') {
      createError.value = 'Enter a valid display name and try again.'
    } else if (error.code === 'INVALID_VAULT_DIRECTORY') {
      createError.value = 'Enter a valid folder name without path separators.'
    } else if (error.code === 'INVALID_VAULT_TAGS') {
      createError.value = 'Tags cannot contain spaces or special symbols.'
    } else {
      createError.value = 'Could not create vault. Try again.'
    }
  } finally {
    if (mounted) {
      operation.value = ''
    }
  }
}

const startEdit = (vault) => {
  if (operation.value || needsRefresh.value) {
    return
  }
  if (vault.registered && !hasApi('updateVault')) {
    return
  }
  editingDirectory.value = vault.directory
  editingWasRegistered.value = Boolean(vault.registered)
  editDraft.value = {
    name: vault.name,
    category: vault.category || '',
    description: vault.description || '',
    tags: Array.isArray(vault.tags) ? [...vault.tags] : [],
    accentColor: vault.accentColor || '',
    coverPositionX: typeof vault.coverPositionX === 'number' ? vault.coverPositionX : 50,
    coverPositionY: typeof vault.coverPositionY === 'number' ? vault.coverPositionY : 50,
  }
  editError.value = ''
  errorMessage.value = ''
}

const cancelEdit = () => {
  if (operation.value) {
    return
  }
  editingDirectory.value = null
  editingWasRegistered.value = false
  editDraft.value = { name: '', category: '', description: '', tags: [], accentColor: '', coverPositionX: 50, coverPositionY: 50 }
  editError.value = ''
}

const refreshAfterMutation = async (failureMessage) => {
  const loaded = await loadCurrentVaults()
  if (!mounted) {
    return
  }
  if (loaded) {
    errorMessage.value = ''
  } else if (loaded === false) {
    needsRefresh.value = true
    errorMessage.value = failureMessage
  }
}

const trashVault = async () => {
  if (operation.value || !vaultToTrash.value) return
  const { directory } = vaultToTrash.value
  operation.value = 'trashing-vault'
  errorMessage.value = ''
  try {
    await api.moveVaultToTrash(directory)
    if (!mounted) return
    vaultToTrash.value = null
    vaults.value = vaults.value.filter((vault) => vault.directory !== directory)
    emit('loaded', vaults.value)
    await refreshAfterMutation('Vault moved to trash. Refresh to update the vault list.')
  } catch (error) {
    if (!mounted) return
    vaultToTrash.value = null
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = 'Could not move this vault to trash. Refresh and try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const closeVaultTrash = () => {
  showVaultTrash.value = false
  confirmDeleteTrashed.value = null
}

const openVaultTrash = async () => {
  if (operation.value) return
  showVaultTrash.value = true
  vaultTrashError.value = ''
  confirmDeleteTrashed.value = null
  trashedVaults.value = []
  operation.value = 'loading-trash'
  try {
    const { items } = await api.getTrashedVaults()
    if (mounted) trashedVaults.value = items
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else vaultTrashError.value = 'Could not load the vault trash.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const restoreVault = async (item) => {
  if (operation.value) return
  operation.value = 'restoring-vault'
  vaultTrashError.value = ''
  confirmDeleteTrashed.value = null
  try {
    await api.restoreTrashedVault(item.id)
    if (!mounted) return
    trashedVaults.value = trashedVaults.value.filter(({ id }) => id !== item.id)
    await refreshAfterMutation('Vault restored. Refresh to update the vault list.')
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else if (error.code === 'VAULT_ALREADY_EXISTS') vaultTrashError.value = 'A folder with this name already exists.'
    else vaultTrashError.value = 'Could not restore this vault. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const deleteTrashedVaultForever = async (item) => {
  if (operation.value || !item) return
  operation.value = 'deleting-vault'
  vaultTrashError.value = ''
  try {
    await api.deleteTrashedVault(item.id)
    if (!mounted) return
    trashedVaults.value = trashedVaults.value.filter(({ id }) => id !== item.id)
    confirmDeleteTrashed.value = null
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else vaultTrashError.value = 'Could not permanently delete this vault. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const emptyAllVaultTrash = async () => {
  if (operation.value) return
  operation.value = 'emptying-vault-trash'
  vaultTrashError.value = ''
  try {
    await api.emptyVaultTrash()
    if (!mounted) return
    trashedVaults.value = []
    confirmDeleteTrashed.value = null
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else vaultTrashError.value = 'Could not empty the vault trash. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const saveVault = async (vault) => {
  if (!vault || operation.value || needsRefresh.value || editingDirectory.value !== vault.directory) {
    return
  }

  const directory = vault.directory
  const name = editDraft.value.name
  const hasExtendedMetadata = Boolean(
    editDraft.value.category.trim() ||
    editDraft.value.description.trim() ||
    editDraft.value.tags.length > 0 ||
    editDraft.value.accentColor
  )

  operation.value = 'saving'
  editError.value = ''
  errorMessage.value = ''

  try {
    if (!vault.registered) {
      const payload = hasExtendedMetadata
        ? {
            name,
            directory,
            category: editDraft.value.category.trim(),
            description: editDraft.value.description.trim(),
            tags: [...editDraft.value.tags],
            accentColor: editDraft.value.accentColor,
          }
        : { name, directory }
      await api.registerVault(payload)
    } else if (hasApi('updateVault')) {
      const updatePayload = {
        name,
        category: editDraft.value.category.trim(),
        description: editDraft.value.description.trim(),
        tags: [...editDraft.value.tags],
        accentColor: editDraft.value.accentColor,
      }
      if (vault.hasCover) {
        updatePayload.coverPositionX = editDraft.value.coverPositionX
        updatePayload.coverPositionY = editDraft.value.coverPositionY
      }
      await api.updateVault(directory, updatePayload)
    }

    if (!mounted) {
      return
    }
    editingDirectory.value = null
    editingWasRegistered.value = false
    editDraft.value = { name: '', category: '', description: '', tags: [], accentColor: '', coverPositionX: 50, coverPositionY: 50 }
    await refreshAfterMutation(
      'Customization was saved, but the list could not be refreshed. Refresh to see the latest state.'
    )
  } catch (error) {
    if (!mounted) {
      return
    }
    if (error.code === 'UNAUTHORIZED') {
      showUnauthorized()
    } else if (error.code === 'INVALID_VAULT_NAME') {
      editError.value = 'Enter a valid display name and try again.'
    } else if (error.code === 'INVALID_VAULT_TAGS') {
      editError.value = 'Tags cannot contain spaces or special symbols.'
    } else if (error.code === 'INVALID_VAULT_DIRECTORY' || error.code === 'VAULT_ALREADY_REGISTERED') {
      editingDirectory.value = null
      editingWasRegistered.value = false
      editDraft.value = { name: '', category: '', description: '', tags: [], accentColor: '', coverPositionX: 50, coverPositionY: 50 }
      const message = error.code === 'INVALID_VAULT_DIRECTORY'
        ? 'This vault folder is no longer available. Refresh and try again.'
        : 'This vault was customized elsewhere. The list has been refreshed.'
      const loaded = await loadCurrentVaults()
      if (mounted && loaded !== null) {
        needsRefresh.value = !loaded
        errorMessage.value = loaded ? message : 'The vault changed, but the list could not be refreshed. Refresh to see the latest state.'
      }
    } else {
      editError.value = 'Could not customize this vault. Try again.'
    }
  } finally {
    if (mounted) {
      operation.value = ''
    }
  }
}

const resetVault = async (vault) => {
  if (operation.value || needsRefresh.value || !vault.registered) {
    return
  }

  operation.value = 'resetting'
  errorMessage.value = ''

  try {
    await api.unregisterVault(vault.id)
    if (!mounted) {
      return
    }
    await refreshAfterMutation(
      'Customization was reset, but the list could not be refreshed. Refresh to see the latest state.'
    )
  } catch (error) {
    if (!mounted) {
      return
    }
    if (error.code === 'UNAUTHORIZED') {
      showUnauthorized()
    } else {
      errorMessage.value = 'Could not reset this vault. Try again.'
    }
  } finally {
    if (mounted) {
      operation.value = ''
    }
  }
}

const togglePin = async (vault) => {
  if (operation.value || needsRefresh.value || !hasApi('updateVault')) return
  operation.value = 'saving'
  errorMessage.value = ''
  try {
    await api.updateVault(vault.directory, { pinned: !vault.pinned })
    if (!mounted) return
    await refreshAfterMutation('Could not refresh vaults after pinning.')
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = 'Could not update pin state. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const persistOrderDirectories = async (nextDirectories, previousVaults = null, previousSortMode = null) => {
  if (operation.value || needsRefresh.value || !hasApi('reorderVaults')) return
  operation.value = 'reordering'
  errorMessage.value = ''
  try {
    const result = await api.reorderVaults(nextDirectories)
    if (!mounted) return
    if (Array.isArray(result?.vaults)) {
      vaults.value = result.vaults
    }
    sortMode.value = 'manual'
    emit('loaded', vaults.value)
  } catch (error) {
    if (!mounted) return
    if (previousVaults) vaults.value = previousVaults
    if (previousSortMode) sortMode.value = previousSortMode
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = 'Could not save vault order. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const handlePointerDragCommit = async ({ directory, targetCategory, targetIndex }) => {
  if (viewMode.value !== 'categories') {
    const visibleDirs = filteredVaults.value.map((v) => v.directory)
    if (!visibleDirs.includes(directory)) return
    const nextVisible = visibleDirs.filter((d) => d !== directory)
    const clampedIdx = Math.max(0, Math.min(nextVisible.length, targetIndex))
    nextVisible.splice(clampedIdx, 0, directory)
    if (nextVisible.every((d, idx) => d === visibleDirs[idx])) return

    let nextDirs
    if (nextVisible.length === vaults.value.length) {
      nextDirs = nextVisible
    } else {
      const visibleSet = new Set(visibleDirs)
      let cursor = 0
      nextDirs = vaults.value.map((v) => (visibleSet.has(v.directory) ? nextVisible[cursor++] : v.directory))
    }

    const previousVaults = vaults.value
    const previousSortMode = sortMode.value
    const byDir = new Map(vaults.value.map((v) => [v.directory, v]))
    vaults.value = nextDirs.map((dir) => byDir.get(dir)).filter(Boolean)
    sortMode.value = 'manual'
    await persistOrderDirectories(nextDirs, previousVaults, previousSortMode)
    return
  }

  const nextCategory = targetCategory === '__uncategorized__' ? '' : targetCategory
  const sourceVault = vaults.value.find((v) => v.directory === directory)
  if (!sourceVault) return
  const categoryChanged = (sourceVault.category || '') !== nextCategory

  const group = categorizedGroups.value.find((g) => g.key === targetCategory)
  const otherDirs = (group?.items ?? []).filter((v) => v.directory !== directory).map((v) => v.directory)
  let nextFullDirs
  if (otherDirs.length === 0) {
    nextFullDirs = vaults.value.map((v) => v.directory)
  } else {
    nextFullDirs = vaults.value.filter((v) => v.directory !== directory).map((v) => v.directory)
    if (targetIndex < otherDirs.length) {
      const anchorIdx = nextFullDirs.indexOf(otherDirs[targetIndex])
      if (anchorIdx >= 0) nextFullDirs.splice(anchorIdx, 0, directory)
      else nextFullDirs.push(directory)
    } else {
      const anchorIdx = nextFullDirs.indexOf(otherDirs[otherDirs.length - 1])
      if (anchorIdx >= 0) nextFullDirs.splice(anchorIdx + 1, 0, directory)
      else nextFullDirs.push(directory)
    }
  }

  const orderChanged = nextFullDirs.some((d, i) => d !== vaults.value[i]?.directory)
  if (!categoryChanged && !orderChanged) return
  if (operation.value || needsRefresh.value) return

  const previousVaults = vaults.value
  const previousSortMode = sortMode.value
  const byDir = new Map(vaults.value.map((v) => [v.directory, { ...v }]))
  if (categoryChanged) {
    const moved = byDir.get(directory)
    if (moved) moved.category = nextCategory
  }
  vaults.value = nextFullDirs.map((dir) => byDir.get(dir)).filter(Boolean)
  if (orderChanged) sortMode.value = 'manual'

  operation.value = 'reordering'
  errorMessage.value = ''
  try {
    if (categoryChanged && hasApi('updateVault')) {
      await api.updateVault(directory, { category: nextCategory })
    }
    if (orderChanged && hasApi('reorderVaults')) {
      const result = await api.reorderVaults(nextFullDirs)
      if (!mounted) return
      if (Array.isArray(result?.vaults)) {
        vaults.value = result.vaults
      }
      emit('loaded', vaults.value)
    } else if (categoryChanged) {
      if (!mounted) return
      await refreshAfterMutation('Category updated, but vaults could not be refreshed.')
    }
  } catch (error) {
    if (!mounted) return
    vaults.value = previousVaults
    sortMode.value = previousSortMode
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = categoryChanged ? 'Could not move vault to category.' : 'Could not save vault order. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const {
  pointerDrag,
  pointerDragTarget,
  isPointerDragging,
  draggedCardStyle,
  startPointer: startPointerDrag,
  suppressDragClick,
} = useVaultPointerDrag({
  containerRef: vaultsDragContainerRef,
  viewMode,
  filteredVaults,
  categorizedGroups,
  disabled: computed(() => Boolean(operation.value || needsRefresh.value || editingDirectory.value)),
  onCommit: handlePointerDragCommit,
})

const displayFlatItems = computed(() => {
  const drag = pointerDrag.value
  if (!drag || viewMode.value === 'categories') {
    return filteredVaults.value.map((vault) => ({
      type: 'vault',
      key: vault.id || vault.directory,
      vault,
    }))
  }
  let draggedVault = null
  const list = []
  for (const vault of filteredVaults.value) {
    if (vault.directory === drag.directory) draggedVault = vault
    else list.push({ type: 'vault', key: vault.id || vault.directory, vault })
  }
  if (pointerDragTarget.value && pointerDragTarget.value.category == null) {
    const insertAt = Math.max(0, Math.min(list.length, pointerDragTarget.value.index))
    list.splice(insertAt, 0, { type: 'placeholder', key: '__vault_placeholder__' })
  }
  if (draggedVault) {
    list.push({ type: 'vault', key: draggedVault.id || draggedVault.directory, vault: draggedVault })
  }
  return list
})

const clearCardDrag = () => {
  draggingDirectory.value = null
  dragOverDirectory.value = null
  dragOverCategory.value = null
}

const handleCardDragStart = (vault, event) => {
  if (operation.value || needsRefresh.value || editingDirectory.value) {
    event.preventDefault?.()
    return
  }
  draggingDirectory.value = vault.directory
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', vault.directory)
  }
}

const handleCardDragOver = (vault, event) => {
  if (event.dataTransfer?.types?.includes?.('Files') || draggingDirectory.value) {
    dragOverDirectory.value = vault.directory
  }
}

const handleCardDragLeave = (vault, event) => {
  if (event.currentTarget?.contains?.(event.relatedTarget)) return
  if (dragOverDirectory.value === vault.directory) {
    dragOverDirectory.value = null
  }
}

const handleCardDrop = async (targetVault, event) => {
  const droppedFile = event.dataTransfer?.files?.[0]
  if (droppedFile && !draggingDirectory.value) {
    clearCardDrag()
    await uploadCoverFile(targetVault, droppedFile)
    return
  }

  const sourceDir = draggingDirectory.value || event.dataTransfer?.getData?.('text/plain')
  clearCardDrag()
  if (!sourceDir || sourceDir === targetVault.directory) return

  const dirs = vaults.value.map((v) => v.directory)
  const fromIdx = dirs.indexOf(sourceDir)
  const toIdx = dirs.indexOf(targetVault.directory)
  if (fromIdx < 0 || toIdx < 0) return

  const next = [...dirs]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved)

  if (viewMode.value === 'categories') {
    const sourceVault = vaults.value.find((v) => v.directory === sourceDir)
    if (sourceVault && sourceVault.category !== targetVault.category && hasApi('updateVault')) {
      await api.updateVault(sourceDir, { category: targetVault.category || '' })
    }
  }

  await persistOrderDirectories(next)
}

const handleCategoryDragOver = (categoryKey) => {
  if (draggingDirectory.value) {
    dragOverCategory.value = categoryKey
  }
}

const handleCategoryDragLeave = (categoryKey, event) => {
  if (event.currentTarget?.contains?.(event.relatedTarget)) return
  if (dragOverCategory.value === categoryKey) {
    dragOverCategory.value = null
  }
}

const handleCategoryDrop = async (categoryKey, event = null) => {
  const sourceDir = draggingDirectory.value || event?.dataTransfer?.getData?.('text/plain')
  clearCardDrag()
  if (!sourceDir || !hasApi('updateVault')) return
  const targetCategory = categoryKey === '__uncategorized__' ? '' : categoryKey
  const sourceVault = vaults.value.find((v) => v.directory === sourceDir)
  if (!sourceVault || sourceVault.category === targetCategory) return

  operation.value = 'saving'
  errorMessage.value = ''
  try {
    await api.updateVault(sourceDir, { category: targetCategory })
    if (!mounted) return
    await refreshAfterMutation('Category updated, but vaults could not be refreshed.')
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = 'Could not move vault to category.'
  } finally {
    if (mounted) operation.value = ''
  }
}

const revokeCoverCropUrl = (crop) => {
  if (crop?.previewUrl && typeof URL?.revokeObjectURL === 'function') {
    URL.revokeObjectURL(crop.previewUrl)
  }
}

const cancelCoverCrop = () => {
  if (operation.value) return
  revokeCoverCropUrl(coverCrop.value)
  coverCrop.value = null
}

const confirmCoverCrop = async () => {
  if (!coverCrop.value || operation.value) return
  const { vault, file, posX, posY } = coverCrop.value
  const uploaded = await uploadCoverFile(vault, file, { posX, posY })
  if (uploaded && mounted) {
    revokeCoverCropUrl(coverCrop.value)
    coverCrop.value = null
  }
}

const triggerCoverInput = (vault) => {
  if (operation.value || needsRefresh.value || !hasApi('uploadVaultCover')) return
  coverTargetVault.value = vault
  if (coverFileInputRef.value) {
    coverFileInputRef.value.value = ''
    coverFileInputRef.value.click()
  }
}

const uploadCoverFile = async (vault, file, position = null) => {
  if (!vault || !file || operation.value || !hasApi('uploadVaultCover')) return false
  operation.value = 'uploading'
  errorMessage.value = ''
  try {
    if (position) await api.uploadVaultCover(vault.directory, file, position)
    else await api.uploadVaultCover(vault.directory, file)
    if (!mounted) return false
    await refreshAfterMutation('Cover uploaded, but vaults could not be refreshed.')
    return true
  } catch (error) {
    if (!mounted) return false
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else if (error.code === 'VAULT_COVER_TOO_LARGE') errorMessage.value = 'Cover image exceeds the 25 MiB limit.'
    else if (error.code === 'UNSUPPORTED_IMAGE_TYPE') errorMessage.value = 'Use a PNG, JPEG, WebP, or GIF image.'
    else errorMessage.value = 'Could not upload cover image. Try again.'
    return false
  } finally {
    if (mounted) operation.value = ''
  }
}

const handleCoverFileSelected = async (event) => {
  const file = event.target?.files?.[0]
  const target = coverTargetVault.value
  coverTargetVault.value = null
  if (!file || !target) return
  if (typeof URL?.createObjectURL === 'function') {
    revokeCoverCropUrl(coverCrop.value)
    coverCrop.value = {
      vault: target,
      file,
      previewUrl: URL.createObjectURL(file),
      posX: typeof target.coverPositionX === 'number' ? target.coverPositionX : 50,
      posY: typeof target.coverPositionY === 'number' ? target.coverPositionY : 50,
    }
    return
  }
  await uploadCoverFile(target, file)
}

const removeCover = async (vault) => {
  if (!vault || operation.value || !hasApi('deleteVaultCover')) return
  operation.value = 'saving'
  errorMessage.value = ''
  try {
    await api.deleteVaultCover(vault.directory)
    if (!mounted) return
    await refreshAfterMutation('Cover removed, but vaults could not be refreshed.')
  } catch (error) {
    if (!mounted) return
    if (error.code === 'UNAUTHORIZED') showUnauthorized()
    else errorMessage.value = 'Could not remove cover image. Try again.'
  } finally {
    if (mounted) operation.value = ''
  }
}

onMounted(() => {
  if (Array.isArray(props.initialVaults)) {
    vaults.value = props.initialVaults
    hasLoaded.value = true
    needsRefresh.value = false
    if (props.refreshInitialVaults) {
      const generation = operationGeneration
      void loadCurrentVaults(() => mounted && generation === operationGeneration)
    } else {
      emit('loaded', props.initialVaults)
    }
    return
  }
  refreshVaults()
})

onBeforeUnmount(() => {
  mounted = false
  revokeCoverCropUrl(coverCrop.value)
})
</script>

<style scoped>
.trashed-vaults {
  display: grid;
  gap: 0.65rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.trashed-vaults li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  overflow-wrap: anywhere;
}

.trashed-vault-actions,
.vault-trash-confirm-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
}

.vault-trash-confirm {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--ayame-error-border);
  border-left: 2px solid var(--ayame-error);
  border-radius: var(--radius-xs);
  background: var(--ayame-error-bg);
  color: var(--ayame-text);
  font-size: 0.84rem;
}
</style>
