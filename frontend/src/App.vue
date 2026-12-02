<template>
  <main
    class="ayame-app"
    :class="{
      'ayame-app--fullscreen': view === 'authenticated' && resolvedVault,
      'ayame-app--workspace': view === 'authenticated' && !resolvedVault,
    }"
  >
    <AppHeader
      v-if="!resolvedVault"
      :authenticated="view === 'authenticated'"
      :pending="pending"
      :disabled="pending || editorSaving || editorReloading"
      @open-account="showAccountModal = true"
      @logout="requestLogout"
    />

    <template v-if="!resolvedVault && view !== 'authenticated'">
      <p class="ayame-tagline">A place to think.</p>
      <div class="ayame-divider" aria-hidden="true"></div>
    </template>

    <div
      v-if="view === 'loading'"
      data-testid="loading-state"
      class="status-message"
    >
      Loading Ayame...
    </div>

    <div
      v-else-if="view === 'error'"
      data-testid="error-state"
    >
      <h2>Unable to connect</h2>
      <p class="error-message" role="alert" aria-live="polite">
        {{ errorMessage || 'Ayame could not reach the server.' }}
      </p>
      <button
        type="button"
        class="btn btn-secondary"
        data-testid="retry-button"
        @click="fetchStatus"
      >
        <RefreshCw :size="14" aria-hidden="true" />
        Retry
      </button>
    </div>

    <SetupForm
      v-else-if="view === 'setup'"
      :pending="pending"
      :error-message="errorMessage"
      :initial-username="preservedUsername"
      @submit="handleSetupSubmit"
    />

    <LoginForm
      v-else-if="view === 'login'"
      :pending="pending"
      :error-message="errorMessage"
      :initial-username="preservedUsername"
      @submit="handleLoginSubmit"
    />

    <section
      v-else-if="view === 'authenticated'"
      data-testid="authenticated-shell"
      class="workspace"
    >
      <VaultBrowser
        v-if="resolvedVault"
        :vault="resolvedVault"
        :pending="pending"
        :editor-saving="editorSaving"
        :editor-reloading="editorReloading"
        @back="handleCloseVault"
        @unauthorized="handleVaultUnauthorized"
        @state="handleEditorState"
        @logout="requestLogout"
        @open-account="showAccountModal = true"
      />
      <div
        v-else-if="resolvingVault"
        data-testid="vault-resolving-state"
        class="status-message workspace-loading-pad"
        role="status"
        aria-busy="true"
      >
        Loading vault...
      </div>
      <VaultsPanel
        v-else
        :initial-vaults="prefetchedVaults ?? knownVaults"
        :refresh-initial-vaults="prefetchedVaults === null && knownVaults !== null"
        @loaded="handleVaultsLoaded"
        @open="handleOpenVault"
        @unauthorized="handleVaultUnauthorized"
      >
        <template #mural>
          <MuralPanel @state="handleEditorState" @unauthorized="handleVaultUnauthorized" />
        </template>
        <template #scratchpad>
          <MuralScratchpad @unauthorized="handleVaultUnauthorized" />
        </template>
      </VaultsPanel>
      <p
        v-if="errorMessage"
        class="error-message workspace-global-error"
        role="alert"
        aria-live="polite"
      >
        {{ errorMessage }}
      </p>
    </section>

    <AccountModal
      v-if="showAccountModal && view === 'authenticated'"
      @close="showAccountModal = false"
      @unauthorized="handleVaultUnauthorized"
    />

    <ConfirmModal
      v-if="logoutConfirm"
      title="Sign out?"
      title-id="logout-title"
      subtitle="Pending editor edits"
      message="Discard your unsaved changes and log out?"
      cancel-label="Keep editing"
      confirm-label="Discard changes and log out"
      cancel-test-id="logout-keep-editing"
      confirm-test-id="logout-discard-changes"
      backdrop-class="logout-confirm"
      :disabled="editorSaving || editorReloading"
      @cancel="logoutConfirm = false"
      @confirm="confirmLogout"
    />
  </main>
</template>

<script setup>
import { RefreshCw } from '@lucide/vue'
import { ref, shallowRef, watch, onMounted, onUnmounted, provide } from 'vue'
import AppHeader from './components/AppHeader.vue'
import ConfirmModal from './components/ConfirmModal.vue'
import SetupForm from './auth/SetupForm.vue'
import LoginForm from './auth/LoginForm.vue'
import AccountModal from './auth/AccountModal.vue'
import VaultsPanel from './vaults/VaultsPanel.vue'
import VaultBrowser from './vaults/VaultBrowser.vue'
import MuralPanel from './mural/MuralPanel.vue'
import MuralScratchpad from './mural/MuralScratchpad.vue'
import { createMuralNoteCache, muralNoteCacheKey } from './mural/noteCache.js'
import * as authApi from './auth/api.js'
import * as vaultApi from './vaults/api.js'
import { createNoteCache, noteCacheKey } from './vaults/noteCache.js'
import { clearVaultNavigation } from './vaults/vaultNavigationStorage.js'
import { createVaultWorkspaceCache, vaultWorkspaceCacheKey } from './vaults/vaultWorkspaceCache.js'
import { isValidVaultDirectory, useAyameRouter } from './router/index.js'

const { router, route } = useAyameRouter()
const noteCache = createNoteCache((directory, path) => vaultApi.getVaultMarkdown(directory, path))
provide(noteCacheKey, noteCache)
const muralNoteCache = shallowRef(createMuralNoteCache())
provide(muralNoteCacheKey, muralNoteCache)
const vaultWorkspaceCache = createVaultWorkspaceCache()
provide(vaultWorkspaceCacheKey, vaultWorkspaceCache)

const view = ref('loading')
const pending = ref(false)
const errorMessage = ref('')
const preservedUsername = ref('')
const resolvedVault = ref(null)
const resolvingVault = ref(false)
const knownVaults = ref(null)
const prefetchedVaults = ref(null)
const editorDirty = ref(false)
const editorSaving = ref(false)
const editorReloading = ref(false)
const logoutConfirm = ref(false)
const showAccountModal = ref(false)

let isMounted = true
let authGeneration = 0
let vaultResolveGeneration = 0

const unregisterMuralGuard = router.beforeEach((to, from) => {
  if (from.name === 'vaults' && to.name !== 'vaults' && (editorDirty.value || editorSaving.value || editorReloading.value)) {
    return false
  }
  return true
})

const ensureInitialRouteReady = async () => {
  if (route.value.matched.length === 0) {
    try {
      await router.replace(router.options.history.location || '/')
    } catch {}
  }
}

const handleVaultsLoaded = (vaults) => {
  if (Array.isArray(vaults)) {
    const directories = new Set(vaults.map((vault) => vault.directory))
    for (const { directory } of knownVaults.value ?? []) {
      if (!directories.has(directory)) {
        noteCache.invalidate(directory)
        vaultWorkspaceCache.invalidate(directory)
      }
    }
    knownVaults.value = vaults
  }
  prefetchedVaults.value = null
}

const syncVaultFromRoute = async () => {
  if (route.value.matched.length === 0) {
    await ensureInitialRouteReady()
  }
  if (!isMounted || view.value !== 'authenticated') {
    return
  }

  const currentName = route.value.name
  if (currentName === 'vaults') {
    vaultResolveGeneration++
    resolvingVault.value = false
    resolvedVault.value = null
    editorDirty.value = false
    editorSaving.value = false
    editorReloading.value = false
    return
  }

  if (currentName === 'not-found') {
    vaultResolveGeneration++
    resolvingVault.value = false
    resolvedVault.value = null
    errorMessage.value = 'Page not found.'
    await router.replace({ name: 'vaults' })
    return
  }

  if (currentName === 'vault') {
    const rawDirectory = route.value.params?.directory
    const directory = typeof rawDirectory === 'string' ? rawDirectory : ''

    if (!isValidVaultDirectory(directory)) {
      vaultResolveGeneration++
      resolvingVault.value = false
      resolvedVault.value = null
      errorMessage.value = 'Invalid vault directory in URL.'
      await router.replace({ name: 'vaults' })
      return
    }

    if (resolvedVault.value && resolvedVault.value.directory === directory) {
      resolvingVault.value = false
      return
    }

    const cached = knownVaults.value?.find((v) => v.directory === directory)
    if (cached) {
      vaultResolveGeneration++
      resolvingVault.value = false
      resolvedVault.value = cached
      return
    }

    const resolveGen = ++vaultResolveGeneration
    const currentAuthGen = authGeneration
    resolvingVault.value = true
    resolvedVault.value = null

    try {
      const result = await vaultApi.getVaults()
      if (
        !isMounted ||
        resolveGen !== vaultResolveGeneration ||
        currentAuthGen !== authGeneration ||
        view.value !== 'authenticated'
      ) {
        return
      }
      const vaults = Array.isArray(result?.vaults) ? result.vaults : []
      knownVaults.value = vaults
      const matched = vaults.find((v) => v.directory === directory)
      if (matched) {
        resolvingVault.value = false
        resolvedVault.value = matched
      } else {
        resolvingVault.value = false
        resolvedVault.value = null
        prefetchedVaults.value = vaults
        errorMessage.value = `Vault "${directory}" was not found.`
        await router.replace({ name: 'vaults' })
      }
    } catch (err) {
      if (
        !isMounted ||
        resolveGen !== vaultResolveGeneration ||
        currentAuthGen !== authGeneration ||
        view.value !== 'authenticated'
      ) {
        return
      }
      resolvingVault.value = false
      resolvedVault.value = null
      if (err?.code === 'UNAUTHORIZED') {
        handleVaultUnauthorized()
      } else {
        errorMessage.value = 'Could not load vaults. Try again.'
        await router.replace({ name: 'vaults' })
      }
    }
  }
}

const handleOpenVault = async (vault) => {
  if (!vault?.directory) return
  errorMessage.value = ''
  prefetchedVaults.value = null
  const currentVaults = knownVaults.value ?? []
  const existingIdx = currentVaults.findIndex((v) => v.directory === vault.directory)
  if (existingIdx >= 0) {
    const next = [...currentVaults]
    next[existingIdx] = vault
    knownVaults.value = next
  } else {
    knownVaults.value = [...currentVaults, vault]
  }
  await router.push({
    name: 'vault',
    params: {
      directory: vault.directory,
    },
  })
}

const handleCloseVault = async () => {
  editorDirty.value = false
  editorSaving.value = false
  editorReloading.value = false
  errorMessage.value = ''
  if (route.value.name !== 'vaults') {
    await router.push({ name: 'vaults' })
  } else {
    resolvedVault.value = null
  }
}

const fetchStatus = async () => {
  const currentAuthGen = ++authGeneration
  view.value = 'loading'
  errorMessage.value = ''
  await ensureInitialRouteReady()
  try {
    const status = await authApi.getAuthStatus()
    if (!isMounted || currentAuthGen !== authGeneration) return
    if (!status.initialized) {
      view.value = 'setup'
    } else if (status.authenticated) {
      view.value = 'authenticated'
      await syncVaultFromRoute()
    } else {
      view.value = 'login'
    }
  } catch {
    if (!isMounted || currentAuthGen !== authGeneration) return
    view.value = 'error'
    errorMessage.value = 'Ayame could not reach the server.'
  }
}

const handleSetupSubmit = async ({ username, password }) => {
  if (pending.value) {
    return
  }
  pending.value = true
  errorMessage.value = ''

  try {
    await authApi.createOwner({ username, password })
    if (!isMounted) return
    preservedUsername.value = username
    view.value = 'login'
    errorMessage.value = ''
  } catch (err) {
    if (!isMounted) return
    if (err.code === 'INVALID_USERNAME') {
      errorMessage.value = 'Use up to 32 lowercase letters, numbers, dots, underscores, or hyphens.'
    } else if (err.code === 'INVALID_PASSWORD') {
      errorMessage.value = 'Enter a password between 1 and 1024 characters.'
    } else if (err.code === 'OWNER_ALREADY_EXISTS') {
      errorMessage.value = ''
      await fetchStatus()
    } else {
      errorMessage.value = 'Ayame could not reach the server.'
    }
  } finally {
    if (isMounted) {
      pending.value = false
    }
  }
}

const handleLoginSubmit = async ({ username, password, rememberMe }) => {
  if (pending.value) {
    return
  }
  pending.value = true
  errorMessage.value = ''

  try {
    const payload = rememberMe === true
      ? { username, password, rememberMe: true }
      : { username, password }
    await authApi.login(payload)
    if (!isMounted) return
    authGeneration++
    view.value = 'authenticated'
    errorMessage.value = ''
    await syncVaultFromRoute()
  } catch (err) {
    if (!isMounted) return
    if (err.code === 'UNAUTHORIZED') {
      errorMessage.value = 'Invalid username or password.'
    } else if (err.code === 'TOO_MANY_ATTEMPTS') {
      errorMessage.value = 'Too many login attempts. Wait a moment and try again.'
    } else {
      errorMessage.value = 'Ayame could not reach the server.'
    }
  } finally {
    if (isMounted) {
      pending.value = false
    }
  }
}

const requestLogout = () => {
  if (pending.value || editorSaving.value || editorReloading.value) return
  if (editorDirty.value) {
    logoutConfirm.value = true
    return
  }
  handleLogout()
}

const confirmLogout = () => {
  if (editorSaving.value || editorReloading.value) return
  logoutConfirm.value = false
  handleLogout()
}

const handleEditorState = (state) => {
  editorDirty.value = Boolean(state?.dirty)
  editorSaving.value = Boolean(state?.saving)
  editorReloading.value = Boolean(state?.reloading)
}

const clearAuthenticatedState = () => {
  noteCache.clear()
  muralNoteCache.value.clear()
  muralNoteCache.value = createMuralNoteCache()
  vaultWorkspaceCache.clear()
  clearVaultNavigation()
  authGeneration++
  vaultResolveGeneration++
  resolvingVault.value = false
  resolvedVault.value = null
  knownVaults.value = null
  prefetchedVaults.value = null
  editorDirty.value = false
  editorSaving.value = false
  editorReloading.value = false
  logoutConfirm.value = false
  showAccountModal.value = false
}

const handleLogout = async () => {
  if (pending.value || editorSaving.value || editorReloading.value) {
    return
  }
  pending.value = true
  errorMessage.value = ''

  try {
    await authApi.logout()
    if (!isMounted) return
    clearAuthenticatedState()
    view.value = 'login'
    errorMessage.value = ''
    if (route.value.path !== '/') {
      await router.replace({ name: 'vaults' })
    }
  } catch (err) {
    if (!isMounted) return
    if (err.code === 'UNAUTHORIZED') {
      clearAuthenticatedState()
      view.value = 'login'
      errorMessage.value = ''
      if (route.value.path !== '/') {
        await router.replace({ name: 'vaults' })
      }
    } else {
      errorMessage.value = 'Ayame could not reach the server.'
    }
  } finally {
    if (isMounted) {
      pending.value = false
    }
  }
}

const handleVaultUnauthorized = () => {
  clearAuthenticatedState()
  view.value = 'login'
  errorMessage.value = ''
}

watch(
  () => [route.value.name, route.value.params?.directory, route.value.fullPath],
  () => {
    if (view.value === 'authenticated') {
      void syncVaultFromRoute()
    }
  }
)

onMounted(() => {
  isMounted = true
  fetchStatus()
})

onUnmounted(() => {
  unregisterMuralGuard()
  noteCache.clear()
  muralNoteCache.value.clear()
  vaultWorkspaceCache.clear()
  isMounted = false
  authGeneration++
  vaultResolveGeneration++
})
</script>
