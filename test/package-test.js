import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('package entry', () => {
  it('import() exposes the plugin', async () => {
    const plugin = await import('haraka-plugin-headers')
    assert.equal(typeof plugin.register, 'function')
    assert.equal(typeof plugin.from_phish, 'function')
    assert.equal(typeof plugin.normalize_lookalikes, 'function')
  })

  it('require() returns the same module, as plugin loaders do', async () => {
    const plugin = require('haraka-plugin-headers')
    const esm = await import('haraka-plugin-headers')
    assert.equal(plugin.from_phish, esm.from_phish)
  })

  it('rejects deep imports', async () => {
    await assert.rejects(import('haraka-plugin-headers/config/headers.ini'), {
      code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    })
  })
})
