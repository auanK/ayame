import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getVaults,
  registerVault,
  createVault,
  updateVault,
  reorderVaults,
  uploadVaultCover,
  deleteVaultCover,
  getVaultCoverUrl,
  uploadVaultAttachment,
  getVaultMediaUrl,
  unregisterVault,
  getVaultEntries,
  getVaultMarkdown,
  saveVaultMarkdown,
  createVaultFolder,
  createVaultNote,
  getVaultIndex,
  relocateVaultEntry,
  trashVaultEntry,
  getVaultTrash,
  restoreVaultTrashEntry,
  deleteVaultTrashItem,
  deleteVaultEntryPermanently,
} from './api.js'

const originalFetch = globalThis.fetch
const v2Defaults = {
  position: null,
  category: '',
  tags: [],
  description: '',
  accentColor: '',
  pinned: false,
  hasCover: false,
  coverUpdatedAt: null,
  coverPositionX: 50,
  coverPositionY: 50,
  noteCount: 0,
  lastModifiedAt: null,
}
const detected = { id: null, name: 'personal', directory: 'Personal Dir', registered: false, ...v2Defaults }
const customized = { id: 'vault-1', name: 'Personal Notes', directory: 'personal', registered: true, ...v2Defaults }
const revision = 'a'.repeat(64)

const response = (status, body, rejectsJson = false) => ({
  status,
  json: rejectsJson ? vi.fn().mockRejectedValue(new SyntaxError()) : vi.fn().mockResolvedValue(body),
})

const expectCode = async (promise, code) => {
  await expect(promise).rejects.toMatchObject({ code })
}

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

describe('vault API', () => {
  describe('getVaults', () => {
    it('uses GET, same-origin credentials, and validates mixed results while dropping unknown fields', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, {
        vaults: [detected, { ...customized, serverLocation: '/private/server/path' }],
        extra: 'ignored',
      }))

      await expect(getVaults()).resolves.toEqual({
        vaults: [detected, customized],
      })
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults', {
        method: 'GET',
        credentials: 'same-origin',
      })
    })

    it('accepts an empty authoritative list', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, { vaults: [] }))
      await expect(getVaults()).resolves.toEqual({ vaults: [] })
    })

    it.each([
      ['non-object response', null],
      ['missing list', {}],
      ['non-array list', { vaults: {} }],
      ['invalid entry', { vaults: ['personal'] }],
      ['empty name', { vaults: [{ ...detected, name: '' }] }],
      ['empty directory', { vaults: [{ ...detected, directory: '' }] }],
      ['invalid registered flag', { vaults: [{ ...detected, registered: 0 }] }],
      ['missing registered ID', { vaults: [{ ...customized, id: '' }] }],
      ['null registered ID', { vaults: [{ ...customized, id: null }] }],
      ['detected string ID', { vaults: [{ ...detected, id: 'unexpected' }] }],
    ])('rejects %s', async (_description, body) => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, body))
      await expectCode(getVaults(), 'INVALID_VAULT_RESPONSE')
    })

    it('rejects invalid JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, null, true))
      await expectCode(getVaults(), 'INVALID_VAULT_RESPONSE')
    })

    it('distinguishes unauthorized, failed, unexpected status, and network errors', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(401, {}))
      await expectCode(getVaults(), 'UNAUTHORIZED')

      globalThis.fetch.mockResolvedValueOnce(response(500, {}))
      await expectCode(getVaults(), 'FAILED_TO_FETCH_VAULTS')

      globalThis.fetch.mockResolvedValueOnce(response(201, { vaults: [] }))
      await expectCode(getVaults(), 'FAILED_TO_FETCH_VAULTS')

      globalThis.fetch.mockRejectedValueOnce(new TypeError('offline'))
      await expectCode(getVaults(), 'FAILED_TO_FETCH_VAULTS')
    })
  })

  describe('registerVault', () => {
    it('sends only the display name and original directory and validates the registered result', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(201, {
        vault: { ...customized, ignored: true },
      }))

      await expect(registerVault({ name: ' Personal Notes ', directory: 'Personal Dir' }))
        .resolves.toEqual({ vault: customized })
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: ' Personal Notes ', directory: 'Personal Dir' }),
      })
    })

    it.each([
      ['missing result', {}],
      ['detected result', { vault: detected }],
      ['malformed result', { vault: { ...customized, directory: '' } }],
    ])('rejects %s', async (_description, body) => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(201, body))
      await expectCode(registerVault({ name: 'Notes', directory: 'personal' }), 'INVALID_VAULT_RESPONSE')
    })

    it('requires exactly 201 and maps only known status/code pairs', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(200, { vault: customized }))
      await expectCode(registerVault({ name: 'Notes', directory: 'personal' }), 'FAILED_TO_REGISTER_VAULT')

      for (const [status, error, expected] of [
        [400, 'INVALID_VAULT_NAME', 'INVALID_VAULT_NAME'],
        [400, 'INVALID_VAULT_DIRECTORY', 'INVALID_VAULT_DIRECTORY'],
        [409, 'VAULT_ALREADY_REGISTERED', 'VAULT_ALREADY_REGISTERED'],
        [401, 'anything', 'UNAUTHORIZED'],
        [409, 'INVALID_VAULT_NAME', 'FAILED_TO_REGISTER_VAULT'],
        [422, 'INVALID_VAULT_NAME', 'FAILED_TO_REGISTER_VAULT'],
      ]) {
        globalThis.fetch.mockResolvedValueOnce(response(status, { error }))
        await expectCode(registerVault({ name: 'Notes', directory: 'personal' }), expected)
      }
    })

    it('maps malformed and unknown failures to the generic operation error', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(400, null, true))
      await expectCode(registerVault({ name: 'Notes', directory: 'personal' }), 'FAILED_TO_REGISTER_VAULT')

      globalThis.fetch.mockRejectedValueOnce(new TypeError('offline'))
      await expectCode(registerVault({ name: 'Notes', directory: 'personal' }), 'FAILED_TO_REGISTER_VAULT')
    })
  })

  describe('unregisterVault', () => {
    it('uses DELETE, encodes the ID, and requires exactly 204', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(204))

      await expect(unregisterVault('id /?')).resolves.toEqual({ ok: true })
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults/id%20%2F%3F', {
        method: 'DELETE',
        credentials: 'same-origin',
      })

      globalThis.fetch.mockResolvedValueOnce(response(200))
      await expectCode(unregisterVault('vault-1'), 'FAILED_TO_UNREGISTER_VAULT')
    })

    it('distinguishes unauthorized and network errors', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(401))
      await expectCode(unregisterVault('vault-1'), 'UNAUTHORIZED')

      globalThis.fetch.mockRejectedValueOnce(new TypeError('offline'))
      await expectCode(unregisterVault('vault-1'), 'FAILED_TO_UNREGISTER_VAULT')
    })
  })

  describe('getVaultEntries', () => {
    it('uses GET, same-origin credentials, encodes directory and query path, and validates entries', async () => {
      const validBody = {
        directory: 'personal space',
        path: 'projects/ayame',
        entries: [
          { name: 'notes', path: 'projects/ayame/notes', type: 'directory' },
          { name: 'README.md', path: 'projects/ayame/README.md', type: 'file' },
          { name: 'odd-file', path: null, type: 'file' },
        ],
      }
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, validBody))

      const result = await getVaultEntries('personal space', 'projects/ayame')
      expect(result).toEqual(validBody)
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/vaults/personal%20space/entries?path=projects%2Fayame',
        {
          method: 'GET',
          credentials: 'same-origin',
        }
      )
    })

    it('omits query string when path is empty or omitted', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, {
        directory: 'personal',
        path: '',
        entries: [],
      }))

      await getVaultEntries('personal')
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults/personal/entries', {
        method: 'GET',
        credentials: 'same-origin',
      })
    })

    it.each([
      ['non-object response', null],
      ['missing entries array', { directory: 'd', path: '' }],
      ['non-string directory', { directory: 123, path: '', entries: [] }],
      ['empty directory', { directory: '', path: '', entries: [] }],
      ['non-string path', { directory: 'd', path: 123, entries: [] }],
      ['invalid entry type', { directory: 'd', path: '', entries: [{ name: 'a', path: 'a', type: 'symlink' }] }],
      ['empty entry name', { directory: 'd', path: '', entries: [{ name: '', path: 'a', type: 'file' }] }],
      ['invalid entry path type', { directory: 'd', path: '', entries: [{ name: 'a', path: 123, type: 'file' }] }],
    ])('rejects %s', async (_desc, body) => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, body))
      await expectCode(getVaultEntries('personal'), 'INVALID_VAULT_RESPONSE')
    })

    it('rejects invalid JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, null, true))
      await expectCode(getVaultEntries('personal'), 'INVALID_VAULT_RESPONSE')
    })

    it('maps known 400 and 404 error codes from server', async () => {
      for (const [status, code] of [
        [400, 'INVALID_VAULT_DIRECTORY'],
        [400, 'INVALID_VAULT_PATH'],
        [404, 'VAULT_PATH_NOT_FOUND'],
        [400, 'VAULT_PATH_NOT_DIRECTORY'],
      ]) {
        globalThis.fetch = vi.fn().mockResolvedValueOnce(response(status, { error: code }))
        await expectCode(getVaultEntries('personal'), code)
      }
    })

    it('maps 401 to UNAUTHORIZED, network errors to FAILED_TO_FETCH_ENTRIES', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(401, { error: 'UNAUTHORIZED' }))
      await expectCode(getVaultEntries('personal'), 'UNAUTHORIZED')

      globalThis.fetch.mockResolvedValueOnce(response(500, {}))
      await expectCode(getVaultEntries('personal'), 'FAILED_TO_FETCH_ENTRIES')

      globalThis.fetch.mockRejectedValueOnce(new TypeError('network fail'))
      await expectCode(getVaultEntries('personal'), 'FAILED_TO_FETCH_ENTRIES')
    })
  })

  describe('getVaultMarkdown', () => {
    it('uses GET, same-origin credentials, and encodes directory and path query params', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, {
        directory: 'personal notes',
        path: 'projects/spec 01.md',
        content: '# Spec Content\n',
        revision,
      }))

      const result = await getVaultMarkdown('personal notes', 'projects/spec 01.md')
      expect(result).toEqual({
        directory: 'personal notes',
        path: 'projects/spec 01.md',
        content: '# Spec Content\n',
        revision,
      })
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/vaults/personal%20notes/content?path=projects%2Fspec%2001.md',
        {
          method: 'GET',
          credentials: 'same-origin',
        }
      )
    })

    it('accepts empty file content', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, {
        directory: 'personal',
        path: 'empty.md',
        content: '',
        revision,
      }))

      await expect(getVaultMarkdown('personal', 'empty.md')).resolves.toEqual({
        directory: 'personal',
        path: 'empty.md',
        content: '',
        revision,
      })
    })

    it.each([
      ['non-object response', null],
      ['non-string content', { directory: 'personal', path: 'doc.md', content: 123, revision }],
      ['missing content', { directory: 'personal', path: 'doc.md', revision }],
      ['invalid revision', { directory: 'personal', path: 'doc.md', content: 'text', revision: 'bad' }],
      ['mismatched directory in response', { directory: 'other', path: 'doc.md', content: 'text', revision }],
      ['mismatched path in response', { directory: 'personal', path: 'other.md', content: 'text', revision }],
      ['invalid json', null, true],
    ])('rejects %s with INVALID_VAULT_RESPONSE', async (_desc, body, rejectsJson) => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, body, rejectsJson))
      await expectCode(getVaultMarkdown('personal', 'doc.md'), 'INVALID_VAULT_RESPONSE')
    })

    it('maps known server error codes', async () => {
      const errorCases = [
        [400, 'INVALID_VAULT_DIRECTORY'],
        [400, 'INVALID_VAULT_PATH'],
        [400, 'VAULT_PATH_NOT_FILE'],
        [404, 'VAULT_PATH_NOT_FOUND'],
        [413, 'VAULT_FILE_TOO_LARGE'],
        [415, 'UNSUPPORTED_FILE_TYPE'],
        [422, 'INVALID_FILE_ENCODING'],
      ]

      for (const [status, code] of errorCases) {
        globalThis.fetch = vi.fn().mockResolvedValueOnce(response(status, { error: code }))
        await expectCode(getVaultMarkdown('personal', 'doc.md'), code)
      }
    })

    it('maps 401 to UNAUTHORIZED and network failure to FAILED_TO_FETCH_MARKDOWN', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(401, { error: 'UNAUTHORIZED' }))
      await expectCode(getVaultMarkdown('personal', 'doc.md'), 'UNAUTHORIZED')

      globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('network fail'))
      await expectCode(getVaultMarkdown('personal', 'doc.md'), 'FAILED_TO_FETCH_MARKDOWN')

      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(500, {}))
      await expectCode(getVaultMarkdown('personal', 'doc.md'), 'FAILED_TO_FETCH_MARKDOWN')
    })
  })

  describe('saveVaultMarkdown', () => {
    it('uses PUT, same-origin credentials, JSON body and encoded path, then validates the response', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(200, {
        directory: 'personal notes',
        path: 'projects/spec 01.md',
        revision,
      }))
      const payload = { content: '# Updated 🌸\r\n', expectedRevision: 'b'.repeat(64) }

      await expect(saveVaultMarkdown('personal notes', 'projects/spec 01.md', payload)).resolves.toEqual({
        directory: 'personal notes',
        path: 'projects/spec 01.md',
        revision,
      })
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/vaults/personal%20notes/content?path=projects%2Fspec%2001.md',
        {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )
    })

    it('treats an HTTP 502 as an uncertain save result', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(502, { error: 'BAD_GATEWAY' }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    })

    it.each([
      [401, 'UNAUTHORIZED', 'UNAUTHORIZED'],
      [404, 'VAULT_PATH_NOT_FOUND', 'VAULT_PATH_NOT_FOUND'],
      [400, 'INVALID_VAULT_DIRECTORY', 'INVALID_VAULT_DIRECTORY'],
      [400, 'INVALID_VAULT_PATH', 'INVALID_VAULT_PATH'],
      [400, 'VAULT_PATH_NOT_FILE', 'VAULT_PATH_NOT_FILE'],
      [400, 'INVALID_MARKDOWN_PAYLOAD', 'INVALID_MARKDOWN_PAYLOAD'],
      [409, 'VAULT_FILE_CONFLICT', 'VAULT_FILE_CONFLICT'],
      [413, 'VAULT_FILE_TOO_LARGE', 'VAULT_FILE_TOO_LARGE'],
      [423, 'VAULT_FILE_LOCKED', 'VAULT_FILE_LOCKED'],
      [415, 'UNSUPPORTED_FILE_TYPE', 'UNSUPPORTED_FILE_TYPE'],
      [422, 'INVALID_FILE_ENCODING', 'INVALID_FILE_ENCODING'],
      [422, 'INVALID_MARKDOWN_CONTENT', 'INVALID_MARKDOWN_CONTENT'],
      [500, 'VAULT_SAVE_RESULT_UNKNOWN', 'VAULT_SAVE_RESULT_UNKNOWN'],
      [500, 'OTHER', 'VAULT_SAVE_RESULT_UNKNOWN'],
      [502, 'BAD_GATEWAY', 'VAULT_SAVE_RESULT_UNKNOWN'],
      [503, 'SERVICE_UNAVAILABLE', 'VAULT_SAVE_RESULT_UNKNOWN'],
      [504, 'GATEWAY_TIMEOUT', 'VAULT_SAVE_RESULT_UNKNOWN'],
      [418, 'UNEXPECTED', 'VAULT_SAVE_RESULT_UNKNOWN'],
    ])('maps HTTP %s %s', async (status, serverCode, expected) => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(status, { error: serverCode }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), expected)
    })

    it('treats network loss and unconfirmable success responses as uncertain', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('network fail'))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')

      globalThis.fetch = vi.fn().mockResolvedValue(response(200, null, true))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')

      globalThis.fetch = vi.fn().mockResolvedValue(response(200, { directory: 'other', path: 'note.md', revision }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')

      globalThis.fetch = vi.fn().mockResolvedValue(response(200, { directory: 'personal', path: 'other.md', revision }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')

      globalThis.fetch = vi.fn().mockResolvedValue(response(200, { directory: 'personal', path: 'note.md', revision: 'invalid' }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')
    })

    it('does not retry an uncertain PUT automatically', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(502, { error: 'BAD_GATEWAY' }))
      await expectCode(saveVaultMarkdown('personal', 'note.md', { content: 'x', expectedRevision: revision }), 'VAULT_SAVE_RESULT_UNKNOWN')
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    })
  })

  describe('createVaultFolder & createVaultNote', () => {
    it('creates a folder via POST /vaults/:directory/folders with same-origin credentials and validates response', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(201, {
        directory: 'personal',
        path: 'Projects/Architecture',
        name: 'Architecture',
      }))

      const res = await createVaultFolder('personal', { parentPath: 'Projects', name: 'Architecture' })
      expect(res).toEqual({
        directory: 'personal',
        path: 'Projects/Architecture',
        name: 'Architecture',
      })
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults/personal/folders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentPath: 'Projects', name: 'Architecture' }),
      })
    })

    it('maps folder creation errors and rejects malformed 201 responses', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(401, { error: 'UNAUTHORIZED' }))
      await expectCode(createVaultFolder('personal', { parentPath: '', name: 'A' }), 'UNAUTHORIZED')

      globalThis.fetch = vi.fn().mockResolvedValue(response(409, { error: 'VAULT_ENTRY_EXISTS' }))
      await expectCode(createVaultFolder('personal', { parentPath: '', name: 'A' }), 'VAULT_ENTRY_EXISTS')

      globalThis.fetch = vi.fn().mockResolvedValue(response(400, { error: 'INVALID_ENTRY_NAME' }))
      await expectCode(createVaultFolder('personal', { parentPath: '', name: 'A' }), 'INVALID_ENTRY_NAME')

      globalThis.fetch = vi.fn().mockResolvedValue(response(201, { directory: 'other', path: 'A', name: 'A' }))
      await expectCode(createVaultFolder('personal', { parentPath: '', name: 'A' }), 'INVALID_VAULT_RESPONSE')
    })

    it('creates a note via POST /vaults/:directory/notes and validates revision', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(201, {
        directory: 'personal',
        path: 'Projects/Architecture.md',
        revision,
      }))

      const res = await createVaultNote('personal', { parentPath: 'Projects', name: 'Architecture' })
      expect(res).toEqual({
        directory: 'personal',
        path: 'Projects/Architecture.md',
        revision,
      })
      expect(globalThis.fetch).toHaveBeenCalledWith('/vaults/personal/notes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentPath: 'Projects', name: 'Architecture' }),
      })
    })

    it('maps note creation errors including 415 UNSUPPORTED_FILE_TYPE and 409 VAULT_ENTRY_EXISTS', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(response(401, { error: 'UNAUTHORIZED' }))
      await expectCode(createVaultNote('personal', { parentPath: '', name: 'A.md' }), 'UNAUTHORIZED')

      globalThis.fetch = vi.fn().mockResolvedValue(response(409, { error: 'VAULT_ENTRY_EXISTS' }))
      await expectCode(createVaultNote('personal', { parentPath: '', name: 'A.md' }), 'VAULT_ENTRY_EXISTS')

      globalThis.fetch = vi.fn().mockResolvedValue(response(415, { error: 'UNSUPPORTED_FILE_TYPE' }))
      await expectCode(createVaultNote('personal', { parentPath: '', name: 'A.txt' }), 'UNSUPPORTED_FILE_TYPE')

      globalThis.fetch = vi.fn().mockResolvedValue(response(201, { directory: 'personal', path: 'A.md', revision: 'bad' }))
      await expectCode(createVaultNote('personal', { parentPath: '', name: 'A.md' }), 'INVALID_VAULT_RESPONSE')
    })

    it('supports index, relocate, trash, restore, and delete operations', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        response(200, { directory: 'personal', complete: true, folders: [], files: ['A.md'], notes: [] })
      )
      await expect(getVaultIndex('personal')).resolves.toMatchObject({ directory: 'personal', files: ['A.md'] })

      globalThis.fetch.mockResolvedValueOnce(
        response(200, { directory: 'personal', oldPath: 'A.md', newPath: 'B.md', updatedFiles: [], failedFiles: [] })
      )
      await expect(relocateVaultEntry('personal', { sourcePath: 'A.md', targetPath: 'B.md' })).resolves.toMatchObject({
        oldPath: 'A.md',
        newPath: 'B.md',
      })

      globalThis.fetch.mockResolvedValueOnce(
        response(200, { directory: 'personal', id: 'trash-1', originalPath: 'B.md', name: 'B.md', type: 'file' })
      )
      await expect(trashVaultEntry('personal', { path: 'B.md' })).resolves.toMatchObject({ id: 'trash-1' })

      globalThis.fetch.mockResolvedValueOnce(
        response(200, { directory: 'personal', items: [{ id: 'trash-1', originalPath: 'B.md' }] })
      )
      await expect(getVaultTrash('personal')).resolves.toMatchObject({ items: [{ id: 'trash-1' }] })

      globalThis.fetch.mockResolvedValueOnce(
        response(200, { directory: 'personal', id: 'trash-1', path: 'B.md', type: 'file' })
      )
      await expect(restoreVaultTrashEntry('personal', { id: 'trash-1' })).resolves.toMatchObject({ path: 'B.md' })

      globalThis.fetch.mockResolvedValueOnce(response(200, { directory: 'personal', id: 'trash-1' }))
      await expect(deleteVaultTrashItem('personal', 'trash-1')).resolves.toMatchObject({ id: 'trash-1' })

      globalThis.fetch.mockResolvedValueOnce(response(200, { directory: 'personal', path: 'B.md', type: 'file' }))
      await expect(deleteVaultEntryPermanently('personal', { path: 'B.md' })).resolves.toMatchObject({ path: 'B.md' })
    })

    it('supports createVault, updateVault, reorderVaults, and vault cover lifecycle', async () => {
      globalThis.fetch = vi.fn()
        .mockResolvedValueOnce(response(201, { vault: customized }))
        .mockResolvedValueOnce(response(200, { vault: { ...customized, category: 'Lore', tags: ['rpg'] } }))
        .mockResolvedValueOnce(response(200, { vaults: [customized] }))
        .mockResolvedValueOnce(response(200, { vault: { ...customized, hasCover: true, coverUpdatedAt: 12345 } }))
        .mockResolvedValueOnce(response(415, { error: 'UNSUPPORTED_IMAGE_TYPE' }))
        .mockResolvedValueOnce(response(200, { vault: { ...customized, hasCover: false, coverUpdatedAt: null } }))

      const created = await createVault({ name: 'Personal Notes', category: 'Lore', createWelcomeNote: true })
      expect(created.vault).toEqual(customized)
      expect(globalThis.fetch).toHaveBeenNthCalledWith(1, '/vaults/create', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Personal Notes', category: 'Lore', createWelcomeNote: true }),
      })

      const updated = await updateVault('personal', { category: 'Lore', tags: ['rpg'] })
      expect(updated.vault.category).toBe('Lore')
      expect(globalThis.fetch).toHaveBeenNthCalledWith(2, '/vaults/personal', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'Lore', tags: ['rpg'] }),
      })

      const reordered = await reorderVaults(['personal'])
      expect(reordered.vaults).toEqual([customized])
      expect(globalThis.fetch).toHaveBeenNthCalledWith(3, '/vaults/order', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ directories: ['personal'] }),
      })

      const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
      const covered = await uploadVaultCover('personal', blob)
      expect(covered.vault.hasCover).toBe(true)
      expect(globalThis.fetch).toHaveBeenNthCalledWith(4, '/vaults/personal/cover', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      })

      await expectCode(uploadVaultCover('personal', new Blob(['<svg/>'], { type: 'image/svg+xml' })), 'UNSUPPORTED_IMAGE_TYPE')

      const removed = await deleteVaultCover('personal')
      expect(removed.vault.hasCover).toBe(false)
      expect(getVaultCoverUrl('Personal Dir', 999)).toBe('/vaults/Personal%20Dir/cover?v=999')
      expect(getVaultCoverUrl('Personal Dir', 999, { thumbnail: true }))
        .toBe('/vaults/Personal%20Dir/cover?v=999&variant=thumbnail')
    })

    it('supports uploadVaultAttachment and getVaultMediaUrl', async () => {
      const img = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
      globalThis.fetch = vi.fn().mockResolvedValueOnce(response(201, {
        directory: 'personal',
        path: 'Attachments/shot.png',
        name: 'shot.png',
        mimeType: 'image/png',
      }))

      const res = await uploadVaultAttachment('personal', img, { fileName: 'shot.png' })
      expect(res.path).toBe('Attachments/shot.png')
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/vaults/personal/attachments?folderPath=Attachments&filename=shot.png',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'image/png' },
          body: img,
        }
      )
      expect(getVaultMediaUrl('personal', 'Attachments/shot.png')).toBe('/vaults/personal/media?path=Attachments%2Fshot.png')
    })
  })
})
