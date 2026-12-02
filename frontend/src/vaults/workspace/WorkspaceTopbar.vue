<template>
  <header class="workspace-topbar">
    <div
      class="workspace-topbar-left"
      :style="explorerOpen ? { width: `${explorerWidth + 1}px` } : undefined"
    >
      <button
        type="button"
        class="workspace-text-button"
        :class="{ 'workspace-text-button--active': explorerOpen }"
        data-testid="toggle-explorer-button"
        :aria-expanded="explorerOpen ? 'true' : 'false'"
        title="Toggle file explorer"
        @click="emit('toggle-explorer')"
      >
        <PanelLeft :size="13" aria-hidden="true" />
        <span>Explorer</span>
      </button>

      <span class="workspace-topbar-divider" aria-hidden="true" />

      <div class="workspace-breadcrumb">
        <button
          type="button"
          class="workspace-breadcrumb-home"
          data-testid="workspace-home-button"
          aria-label="Back to vaults"
          title="Back to vaults"
          :disabled="busySaving"
          @click="emit('back-to-vaults')"
        >
          <ChevronLeft :size="11" aria-hidden="true" />
          <span>Vaults</span>
        </button>

        <span class="workspace-breadcrumb-sep" aria-hidden="true">/</span>

        <div class="vault-dropdown-wrapper">
          <button
            type="button"
            class="vault-name-trigger"
            :class="{ 'vault-name-trigger--open': showVaultMenu }"
            data-testid="vault-name-trigger"
            :aria-expanded="showVaultMenu ? 'true' : 'false'"
            title="Vault menu"
            @click.stop="emit('update:showVaultMenu', !showVaultMenu)"
          >
            <span
              v-if="vault.accentColor"
              class="vault-accent-dot"
              :style="{ backgroundColor: vault.accentColor }"
              aria-hidden="true"
            />
            <span class="vault-name">{{ vault.name }}</span>
            <ChevronDown :size="11" class="vault-name-chevron" aria-hidden="true" />
          </button>

        <div
          v-show="showVaultMenu"
          class="vault-dropdown-menu"
          role="menu"
          data-testid="vault-dropdown-menu"
          @click.stop
        >
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="back-to-vaults-button"
            :disabled="busySaving"
            @click="closeMenu(); emit('back-to-vaults')"
          >
            <FolderOpen :size="14" aria-hidden="true" />
            <span>Switch vault</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="vault-settings-button"
            @click="closeMenu(); emit('open-settings')"
          >
            <Settings :size="14" aria-hidden="true" />
            <span>Vault settings…</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="open-trash-button"
            @click="closeMenu(); emit('open-trash')"
          >
            <Trash2 :size="14" aria-hidden="true" />
            <span>Trash</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="refresh-browser-button"
            :disabled="loadingRoot || refreshing || busySaving"
            @click="closeMenu(); emit('refresh')"
          >
            <RefreshCw :size="14" aria-hidden="true" />
            <span>{{ refreshing ? 'Refreshing…' : 'Refresh vault' }}</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="toggle-readable-line-button"
            @click="closeMenu(); emit('toggle-readable-line')"
          >
            <MoveHorizontal :size="14" aria-hidden="true" />
            <span>Readable line length</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="toggle-properties-button"
            @click="closeMenu(); emit('toggle-properties')"
          >
            <List :size="14" aria-hidden="true" />
            <span>Toggle properties</span>
          </button>
          <div class="dropdown-divider" />
          <button
            type="button"
            class="dropdown-menu-item"
            data-testid="account-settings-button"
            @click="closeMenu(); emit('open-account')"
          >
            <UserRound :size="14" aria-hidden="true" />
            <span>Account &amp; security…</span>
          </button>
          <button
            type="button"
            class="dropdown-menu-item dropdown-menu-item--danger"
            data-testid="logout-button"
            :disabled="logoutDisabled"
            @click="closeMenu(); emit('logout')"
          >
            <LogOut :size="14" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
        </div>
      </div>
    </div>

    <div
      v-if="openTabs.length > 0 || graphTabOpen"
      class="workspace-tabs-bar"
      data-testid="workspace-tabs"
      role="tablist"
    >
      <div
        v-for="tabPath in openTabs"
        :key="tabPath"
        class="workspace-tab-item"
        :class="{ 'workspace-tab-item--active': activeWorkspaceView === 'note' && selectedFile === tabPath }"
        @mousedown.middle.prevent
        @auxclick.middle.prevent="emit('close-tab', tabPath)"
      >
        <button
          type="button"
          class="workspace-tab-btn"
          :class="{ 'workspace-tab--active': activeWorkspaceView === 'note' && selectedFile === tabPath }"
          data-testid="workspace-tab"
          :data-tab-path="tabPath"
          @click="emit('select-note', tabPath)"
        >
          <FileText :size="14" aria-hidden="true" />
          {{ stripMarkdownExtension(tabPath.split('/').pop()) }}
        </button>
        <button
          type="button"
          class="workspace-tab-close"
          data-testid="close-tab-button"
          :data-tab-path="tabPath"
          aria-label="Close tab"
          @click.stop="emit('close-tab', tabPath)"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </div>
      <div
        v-if="graphTabOpen"
        class="workspace-tab-item"
        :class="{ 'workspace-tab-item--active': activeWorkspaceView === 'graph' }"
        data-testid="workspace-graph-tab-item"
        @mousedown.middle.prevent
        @auxclick.middle.prevent="emit('close-graph-tab')"
      >
        <button
          type="button"
          class="workspace-tab-btn"
          :class="{ 'workspace-tab--active': activeWorkspaceView === 'graph' }"
          data-testid="workspace-graph-tab"
          role="tab"
          :aria-selected="activeWorkspaceView === 'graph' ? 'true' : 'false'"
          @click="emit('open-graph')"
        >
          <Network :size="14" aria-hidden="true" />
          Graph
        </button>
        <button
          type="button"
          class="workspace-tab-close"
          data-testid="close-graph-tab-button"
          aria-label="Close graph tab"
          @click.stop="emit('close-graph-tab')"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div v-else class="workspace-tabs-spacer" aria-hidden="true" />

    <nav
      class="workspace-graph-nav"
      data-testid="workspace-graph-nav"
      aria-label="Graph navigation"
    >
      <button
        type="button"
        class="workspace-nav-graph"
        :class="{ 'workspace-nav-graph--active': activeWorkspaceView === 'graph' && graphTabOpen }"
        data-testid="open-graph-button"
        :aria-pressed="activeWorkspaceView === 'graph' && graphTabOpen ? 'true' : 'false'"
        title="Open graph view"
        @click="emit('open-graph')"
      >
        <Network :size="14" class="workspace-graph-icon" aria-hidden="true" />
        <span>Graph</span>
      </button>
    </nav>

    <div class="workspace-topbar-actions">
      <button
        type="button"
        class="workspace-text-button workspace-text-button--icon"
        data-testid="topbar-quick-switcher-button"
        title="Quick switcher (Ctrl+O)"
        aria-label="Quick switcher"
        @click="emit('open-quick-switcher')"
      >
        <Search :size="13" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="workspace-text-button workspace-text-button--icon"
        data-testid="topbar-daily-note-button"
        title="Today's daily note"
        aria-label="Today's daily note"
        @click="emit('open-daily-note')"
      >
        <CalendarDays :size="13" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="workspace-text-button"
        data-testid="command-palette-button"
        title="Commands (Ctrl+P)"
        @click="emit('open-command-palette')"
      >
        <Command :size="13" aria-hidden="true" />
        <span>Commands</span>
      </button>
      <button
        type="button"
        class="workspace-text-button"
        :class="{ 'workspace-text-button--active': contextOpen }"
        data-testid="toggle-right-panel-button"
        :aria-expanded="contextOpen ? 'true' : 'false'"
        title="Toggle contextual panel"
        @click="emit('toggle-context')"
      >
        <PanelRight :size="13" aria-hidden="true" />
        <span>Panel</span>
      </button>
    </div>
  </header>
</template>

<script setup>
import { CalendarDays, ChevronDown, ChevronLeft, Command, FileText, FolderOpen, List, LogOut, MoveHorizontal, Network, PanelLeft, PanelRight, RefreshCw, Search, Settings, Trash2, UserRound, X } from '@lucide/vue'
defineProps({
  vault: { type: Object, required: true },
  explorerOpen: { type: Boolean, default: true },
  explorerWidth: { type: Number, default: 256 },
  contextOpen: { type: Boolean, default: false },
  showVaultMenu: { type: Boolean, default: false },
  openTabs: { type: Array, default: () => [] },
  graphTabOpen: { type: Boolean, default: false },
  activeWorkspaceView: { type: String, default: 'note' },
  selectedFile: { type: String, default: null },
  loadingRoot: { type: Boolean, default: false },
  refreshing: { type: Boolean, default: false },
  busySaving: { type: Boolean, default: false },
  logoutDisabled: { type: Boolean, default: false },
})

const emit = defineEmits([
  'update:showVaultMenu',
  'toggle-explorer',
  'toggle-context',
  'back-to-vaults',
  'open-settings',
  'open-trash',
  'refresh',
  'toggle-readable-line',
  'toggle-properties',
  'open-account',
  'logout',
  'select-note',
  'close-tab',
  'open-graph',
  'close-graph-tab',
  'open-quick-switcher',
  'open-daily-note',
  'open-command-palette',
])

const closeMenu = () => emit('update:showVaultMenu', false)
const stripMarkdownExtension = (name) => String(name || '').replace(/\.md$/i, '')
</script>
