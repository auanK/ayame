const apiError = (code) => {
  const error = new Error(code)
  error.code = code
  return error
}

export const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024

const request = async (url, options, failureCode) => {
  try {
    return await fetch(url, options)
  } catch {
    throw apiError(failureCode)
  }
}

const readJson = async (response) => {
  try {
    return await response.json()
  } catch {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
}

const validateVault = (vault) => {
  if (
    !vault
    || typeof vault !== 'object'
    || Array.isArray(vault)
    || typeof vault.name !== 'string'
    || vault.name.length === 0
    || typeof vault.directory !== 'string'
    || vault.directory.length === 0
    || typeof vault.registered !== 'boolean'
    || (vault.registered && (typeof vault.id !== 'string' || vault.id.length === 0))
    || (!vault.registered && vault.id !== null)
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    id: vault.id,
    name: vault.name,
    directory: vault.directory,
    registered: vault.registered,
    position: typeof vault.position === 'number' ? vault.position : null,
    category: typeof vault.category === 'string' ? vault.category : '',
    tags: Array.isArray(vault.tags) ? vault.tags.filter((t) => typeof t === 'string') : [],
    description: typeof vault.description === 'string' ? vault.description : '',
    accentColor: typeof vault.accentColor === 'string' ? vault.accentColor : '',
    pinned: Boolean(vault.pinned),
    hasCover: Boolean(vault.hasCover),
    coverUpdatedAt: typeof vault.coverUpdatedAt === 'number' ? vault.coverUpdatedAt : null,
    coverPositionX: typeof vault.coverPositionX === 'number' ? vault.coverPositionX : 50,
    coverPositionY: typeof vault.coverPositionY === 'number' ? vault.coverPositionY : 50,
    noteCount: typeof vault.noteCount === 'number' ? vault.noteCount : 0,
    lastModifiedAt: typeof vault.lastModifiedAt === 'number' ? vault.lastModifiedAt : null,
  }
}

const VAULT_400_CODES = [
  'INVALID_VAULT_NAME',
  'INVALID_VAULT_DIRECTORY',
  'INVALID_VAULT_CATEGORY',
  'INVALID_VAULT_TAGS',
  'INVALID_VAULT_DESCRIPTION',
  'INVALID_VAULT_COLOR',
  'INVALID_VAULT_PAYLOAD',
  'INVALID_VAULT_ORDER',
]

const errorResponseCode = async (response, failureCode) => {
  let code
  try {
    code = (await response.json())?.error
  } catch {}

  if (response.status === 400 && VAULT_400_CODES.includes(code)) {
    return code
  }
  if (response.status === 409 && ['VAULT_ALREADY_REGISTERED', 'VAULT_ALREADY_EXISTS'].includes(code)) {
    return code
  }
  if (response.status === 413 && ['VAULT_COVER_TOO_LARGE', 'VAULT_ATTACHMENT_TOO_LARGE'].includes(code)) {
    return code
  }
  if (response.status === 415 && code === 'UNSUPPORTED_IMAGE_TYPE') {
    return code
  }
  return failureCode
}

export const getVaults = async () => {
  const response = await request('/vaults', {
    method: 'GET',
    credentials: 'same-origin',
  }, 'FAILED_TO_FETCH_VAULTS')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    throw apiError('FAILED_TO_FETCH_VAULTS')
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.vaults)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return { vaults: data.vaults.map(validateVault) }
}

export const registerVault = async ({
  name,
  directory,
  category,
  tags,
  description,
  accentColor,
  pinned,
}) => {
  const payload = { name, directory }
  if (category !== undefined) payload.category = category
  if (tags !== undefined) payload.tags = tags
  if (description !== undefined) payload.description = description
  if (accentColor !== undefined) payload.accentColor = accentColor
  if (pinned !== undefined) payload.pinned = pinned

  const response = await request('/vaults', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_REGISTER_VAULT')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 201) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_REGISTER_VAULT'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  const vault = validateVault(data.vault)
  if (!vault.registered) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vault }
}

export const createVault = async (payload) => {
  const response = await request('/vaults/create', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_CREATE_VAULT')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 201) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_CREATE_VAULT'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vault: validateVault(data.vault) }
}

export const updateVault = async (directory, patch) => {
  const response = await request(`/vaults/${encodeURIComponent(directory ?? '')}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  }, 'FAILED_TO_UPDATE_VAULT')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_UPDATE_VAULT'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vault: validateVault(data.vault) }
}

export const reorderVaults = async (directories) => {
  const response = await request('/vaults/order', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ directories }),
  }, 'FAILED_TO_REORDER_VAULTS')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_REORDER_VAULTS'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.vaults)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vaults: data.vaults.map(validateVault) }
}

export const uploadVaultCover = async (directory, blobOrFile, position = null) => {
  const params = new URLSearchParams()
  if (position && Number.isInteger(position.posX) && Number.isInteger(position.posY)) {
    params.set('posX', String(position.posX))
    params.set('posY', String(position.posY))
  }
  const suffix = params.size ? `?${params}` : ''
  const response = await request(`/vaults/${encodeURIComponent(directory ?? '')}/cover${suffix}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'Content-Type': blobOrFile?.type || 'application/octet-stream',
    },
    body: blobOrFile,
  }, 'FAILED_TO_UPLOAD_COVER')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_UPLOAD_COVER'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vault: validateVault(data.vault) }
}

export const deleteVaultCover = async (directory) => {
  const response = await request(`/vaults/${encodeURIComponent(directory ?? '')}/cover`, {
    method: 'DELETE',
    credentials: 'same-origin',
  }, 'FAILED_TO_DELETE_COVER')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_DELETE_COVER'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return { vault: validateVault(data.vault) }
}

export const getVaultCoverUrl = (directory, coverUpdatedAt, { thumbnail = false } = {}) => {
  const base = `/vaults/${encodeURIComponent(directory ?? '')}/cover`
  const query = new URLSearchParams()
  if (coverUpdatedAt) query.set('v', String(coverUpdatedAt))
  if (thumbnail) query.set('variant', 'thumbnail')
  return query.size ? `${base}?${query}` : base
}

export const unregisterVault = async (id) => {
  const response = await request(`/vaults/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  }, 'FAILED_TO_UNREGISTER_VAULT')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 204) {
    throw apiError('FAILED_TO_UNREGISTER_VAULT')
  }
  return { ok: true }
}

const validateEntry = (entry) => {
  if (
    !entry
    || typeof entry !== 'object'
    || Array.isArray(entry)
    || typeof entry.name !== 'string'
    || entry.name.length === 0
    || !['directory', 'file'].includes(entry.type)
    || (entry.path !== null && typeof entry.path !== 'string')
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    name: entry.name,
    path: entry.path,
    type: entry.type,
  }
}

export const getVaultEntries = async (directory, path = '') => {
  const query = path ? `?path=${encodeURIComponent(path)}` : ''
  const url = `/vaults/${encodeURIComponent(directory)}/entries${query}`
  const response = await request(url, {
    method: 'GET',
    credentials: 'same-origin',
  }, 'FAILED_TO_FETCH_ENTRIES')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if (['INVALID_VAULT_DIRECTORY', 'INVALID_VAULT_PATH', 'VAULT_PATH_NOT_FOUND', 'VAULT_PATH_NOT_DIRECTORY'].includes(errorCode)) {
      throw apiError(errorCode)
    }
    throw apiError('FAILED_TO_FETCH_ENTRIES')
  }

  const data = await readJson(response)
  if (
    !data
    || typeof data !== 'object'
    || Array.isArray(data)
    || typeof data.directory !== 'string'
    || data.directory.length === 0
    || typeof data.path !== 'string'
    || !Array.isArray(data.entries)
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    directory: data.directory,
    path: data.path,
    entries: data.entries.map(validateEntry),
  }
}

export const getVaultMarkdown = async (directory, path) => {
  const query = `?path=${encodeURIComponent(path ?? '')}`
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/content${query}`
  const response = await request(url, {
    method: 'GET',
    credentials: 'same-origin',
  }, 'FAILED_TO_FETCH_MARKDOWN')

  if (response.status === 401) {
    throw apiError('UNAUTHORIZED')
  }
  if (response.status !== 200) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if ([
      'INVALID_VAULT_DIRECTORY',
      'INVALID_VAULT_PATH',
      'VAULT_PATH_NOT_FOUND',
      'VAULT_PATH_NOT_FILE',
      'UNSUPPORTED_FILE_TYPE',
      'VAULT_FILE_TOO_LARGE',
      'INVALID_FILE_ENCODING',
    ].includes(errorCode)) {
      throw apiError(errorCode)
    }
    throw apiError('FAILED_TO_FETCH_MARKDOWN')
  }

  const data = await readJson(response)
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.directory !== 'string' ||
    typeof data.path !== 'string' ||
    typeof data.content !== 'string' ||
    typeof data.revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.revision) ||
    data.directory !== directory ||
    data.path !== path
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    directory: data.directory,
    path: data.path,
    content: data.content,
    revision: data.revision,
  }
}

export const saveVaultMarkdown = async (directory, path, { content, expectedRevision }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/content?path=${encodeURIComponent(path ?? '')}`
  const response = await request(url, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, expectedRevision }),
  }, 'VAULT_SAVE_RESULT_UNKNOWN')

  if (response.status === 401) throw apiError('UNAUTHORIZED')
  if (response.status !== 200) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if (response.status === 409 && errorCode === 'VAULT_FILE_CONFLICT') throw apiError(errorCode)
    if (response.status === 404 && errorCode === 'VAULT_PATH_NOT_FOUND') throw apiError(errorCode)
    if (response.status === 400 && errorCode === 'VAULT_PATH_NOT_FILE') throw apiError(errorCode)
    if (response.status === 413 && errorCode === 'VAULT_FILE_TOO_LARGE') throw apiError(errorCode)
    if (response.status === 423 && errorCode === 'VAULT_FILE_LOCKED') throw apiError(errorCode)
    if (response.status === 415 && errorCode === 'UNSUPPORTED_FILE_TYPE') throw apiError(errorCode)
    if (response.status === 400 && ['INVALID_VAULT_DIRECTORY', 'INVALID_VAULT_PATH', 'VAULT_PATH_NOT_FILE', 'INVALID_MARKDOWN_PAYLOAD'].includes(errorCode)) {
      throw apiError(errorCode)
    }
    if (response.status === 422 && ['INVALID_FILE_ENCODING', 'INVALID_MARKDOWN_CONTENT'].includes(errorCode)) {
      throw apiError(errorCode)
    }
    if (response.status === 500 && errorCode === 'VAULT_SAVE_RESULT_UNKNOWN') throw apiError(errorCode)
    throw apiError('VAULT_SAVE_RESULT_UNKNOWN')
  }

  let data
  try {
    data = await readJson(response)
  } catch {
    throw apiError('VAULT_SAVE_RESULT_UNKNOWN')
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.directory !== 'string' ||
    typeof data.path !== 'string' ||
    typeof data.revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.revision) ||
    data.directory !== directory ||
    data.path !== path
  ) {
    throw apiError('VAULT_SAVE_RESULT_UNKNOWN')
  }

  return { directory: data.directory, path: data.path, revision: data.revision }
}

const CREATE_ERROR_CODES = [
  'INVALID_VAULT_DIRECTORY',
  'INVALID_VAULT_PATH',
  'INVALID_CREATE_PAYLOAD',
  'INVALID_ENTRY_NAME',
  'VAULT_PATH_NOT_FOUND',
  'VAULT_PATH_NOT_DIRECTORY',
  'VAULT_ENTRY_EXISTS',
  'UNSUPPORTED_FILE_TYPE',
  'VAULT_CREATE_FAILED',
  'VAULT_CREATE_RESULT_UNKNOWN',
]

export const createVaultFolder = async (directory, { parentPath = '', name }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/folders`
  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentPath, name }),
  }, 'FAILED_TO_CREATE_FOLDER')

  if (response.status === 401) throw apiError('UNAUTHORIZED')
  if (response.status !== 201) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if (CREATE_ERROR_CODES.includes(errorCode)) {
      throw apiError(errorCode)
    }
    throw apiError('FAILED_TO_CREATE_FOLDER')
  }

  const data = await readJson(response)
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.directory !== 'string' ||
    data.directory !== directory ||
    typeof data.path !== 'string' ||
    data.path.length === 0 ||
    typeof data.name !== 'string' ||
    data.name.length === 0
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    directory: data.directory,
    path: data.path,
    name: data.name,
  }
}

export const createVaultNote = async (directory, { parentPath = '', name, content, createParents }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/notes`
  const payload = { parentPath, name }
  if (content !== undefined) payload.content = content
  if (createParents !== undefined) payload.createParents = createParents

  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_CREATE_NOTE')

  if (response.status === 401) throw apiError('UNAUTHORIZED')
  if (response.status !== 201) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if ([...CREATE_ERROR_CODES, 'VAULT_FILE_TOO_LARGE'].includes(errorCode)) {
      throw apiError(errorCode)
    }
    throw apiError('FAILED_TO_CREATE_NOTE')
  }

  const data = await readJson(response)
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.directory !== 'string' ||
    data.directory !== directory ||
    typeof data.path !== 'string' ||
    data.path.length === 0 ||
    typeof data.revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.revision)
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }

  return {
    directory: data.directory,
    path: data.path,
    revision: data.revision,
  }
}

const OPERATION_ERROR_CODES = [
  'VAULT_ALREADY_EXISTS',
  'INVALID_VAULT_DIRECTORY',
  'INVALID_VAULT_PATH',
  'INVALID_OPERATION_PAYLOAD',
  'INVALID_ENTRY_NAME',
  'INVALID_VAULT_MOVE',
  'INVALID_TRASH_ID',
  'VAULT_PATH_NOT_DIRECTORY',
  'VAULT_PATH_NOT_FOUND',
  'VAULT_TRASH_NOT_FOUND',
  'VAULT_ENTRY_EXISTS',
  'VAULT_FILE_CONFLICT',
  'UNSUPPORTED_FILE_TYPE',
  'VAULT_FILE_LOCKED',
  'VAULT_TRASH_RESULT_UNKNOWN',
]

const handleOperationResponse = async (response, fallbackCode) => {
  if (response.status === 401) throw apiError('UNAUTHORIZED')
  if (response.status !== 200) {
    let errorCode
    try {
      errorCode = (await response.json())?.error
    } catch {}
    if (OPERATION_ERROR_CODES.includes(errorCode)) {
      throw apiError(errorCode)
    }
    throw apiError(fallbackCode)
  }
  return readJson(response)
}

export const getTrashedVaults = async () => {
  const response = await request('/vaults/trash', { credentials: 'same-origin' }, 'VAULT_TRASH_LOAD_FAILED')
  return handleOperationResponse(response, 'VAULT_TRASH_LOAD_FAILED')
}

export const moveVaultToTrash = async (directory) => {
  const response = await request(`/vaults/${encodeURIComponent(directory)}/trash-vault`, {
    method: 'POST', credentials: 'same-origin',
  }, 'VAULT_TRASH_FAILED')
  return handleOperationResponse(response, 'VAULT_TRASH_FAILED')
}

export const restoreTrashedVault = async (id) => {
  const response = await request(`/vaults/trash/${encodeURIComponent(id)}/restore`, {
    method: 'POST', credentials: 'same-origin',
  }, 'VAULT_RESTORE_FAILED')
  return handleOperationResponse(response, 'VAULT_RESTORE_FAILED')
}

export const deleteTrashedVault = async (id) => {
  const response = await request(`/vaults/trash/${encodeURIComponent(id)}`, {
    method: 'DELETE', credentials: 'same-origin',
  }, 'VAULT_DELETE_FAILED')
  return handleOperationResponse(response, 'VAULT_DELETE_FAILED')
}

export const emptyVaultTrash = async () => {
  const response = await request('/vaults/trash', {
    method: 'DELETE', credentials: 'same-origin',
  }, 'VAULT_EMPTY_TRASH_FAILED')
  return handleOperationResponse(response, 'VAULT_EMPTY_TRASH_FAILED')
}

export const getVaultIndex = async (directory) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/index`
  const response = await request(url, {
    method: 'GET',
    credentials: 'same-origin',
  }, 'FAILED_TO_FETCH_INDEX')

  const data = await handleOperationResponse(response, 'FAILED_TO_FETCH_INDEX')
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.directory !== 'string' ||
    !Array.isArray(data.folders) ||
    !Array.isArray(data.files) ||
    !Array.isArray(data.notes)
  ) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return data
}

const getVaultIndexMatches = async (directory, endpoint, query, field, signal) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/${endpoint}?${new URLSearchParams(query)}`
  const response = await request(url, { method: 'GET', credentials: 'same-origin', signal }, 'FAILED_TO_FETCH_INDEX')
  const data = await handleOperationResponse(response, 'FAILED_TO_FETCH_INDEX')
  if (!Array.isArray(data?.[field])) throw apiError('INVALID_VAULT_RESPONSE')
  return data[field]
}

export const searchVaultIndex = (directory, query, signal) =>
  getVaultIndexMatches(directory, 'search', { q: query }, 'results', signal)

export const getVaultMentions = (directory, path, signal) =>
  getVaultIndexMatches(directory, 'mentions', { path }, 'mentions', signal)

export const relocateVaultEntry = async (
  directory,
  { sourcePath, targetPath, updateLinks = true, expectedRevision }
) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/relocate`
  const payload = { sourcePath, targetPath, updateLinks }
  if (expectedRevision !== undefined) payload.expectedRevision = expectedRevision

  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_RELOCATE_ENTRY')

  return handleOperationResponse(response, 'FAILED_TO_RELOCATE_ENTRY')
}

export const trashVaultEntry = async (directory, { path, expectedRevision }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/trash`
  const payload = { path }
  if (expectedRevision !== undefined) payload.expectedRevision = expectedRevision

  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_TRASH_ENTRY')

  return handleOperationResponse(response, 'FAILED_TO_TRASH_ENTRY')
}

export const getVaultTrash = async (directory) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/trash`
  const response = await request(url, {
    method: 'GET',
    credentials: 'same-origin',
  }, 'FAILED_TO_FETCH_TRASH')

  const data = await handleOperationResponse(response, 'FAILED_TO_FETCH_TRASH')
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return data
}

export const restoreVaultTrashEntry = async (directory, { id, targetPath }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/trash/restore`
  const payload = { id }
  if (targetPath !== undefined) payload.targetPath = targetPath

  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_RESTORE_TRASH')

  return handleOperationResponse(response, 'FAILED_TO_RESTORE_TRASH')
}

export const deleteVaultTrashItem = async (directory, id) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/trash/${encodeURIComponent(id ?? '')}`
  const response = await request(url, {
    method: 'DELETE',
    credentials: 'same-origin',
  }, 'FAILED_TO_DELETE_TRASH')

  return handleOperationResponse(response, 'FAILED_TO_DELETE_TRASH')
}

export const deleteVaultEntryPermanently = async (directory, { path, expectedRevision }) => {
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/entries`
  const payload = { path }
  if (expectedRevision !== undefined) payload.expectedRevision = expectedRevision

  const response = await request(url, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 'FAILED_TO_DELETE_ENTRY')

  return handleOperationResponse(response, 'FAILED_TO_DELETE_ENTRY')
}

export const getVaultMediaUrl = (directory, path) =>
  `/vaults/${encodeURIComponent(directory ?? '')}/media?path=${encodeURIComponent(path ?? '')}`

export const uploadVaultAttachment = async (
  directory,
  fileOrBlob,
  { folderPath = 'Attachments', fileName } = {}
) => {
  const name = fileName || fileOrBlob?.name || 'image'
  const url = `/vaults/${encodeURIComponent(directory ?? '')}/attachments?folderPath=${encodeURIComponent(folderPath)}&filename=${encodeURIComponent(name)}`
  const response = await request(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': fileOrBlob?.type || 'application/octet-stream',
    },
    body: fileOrBlob,
  }, 'FAILED_TO_UPLOAD_ATTACHMENT')

  if (response.status === 401) throw apiError('UNAUTHORIZED')
  if (response.status !== 201) {
    throw apiError(await errorResponseCode(response, 'FAILED_TO_UPLOAD_ATTACHMENT'))
  }

  const data = await readJson(response)
  if (!data || typeof data !== 'object' || typeof data.path !== 'string' || data.path.length === 0) {
    throw apiError('INVALID_VAULT_RESPONSE')
  }
  return {
    directory: data.directory,
    path: data.path,
    name: data.name,
    mimeType: data.mimeType,
  }
}
