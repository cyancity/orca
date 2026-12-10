import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import { getDefaultSettings } from '../../../shared/orca-profiles/constants'
import { pluginManifestSchema } from '../../../shared/plugins/manifest/plugin-manifest'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { ValidDiscoveredPlugin } from '../discovery/plugin-discovery'
import { UNSCOPED_PLUGIN_HOST_CALL } from '../workers/host-api/plugin-host-call-scope'
import { PluginAppearanceService } from './plugin-appearance-service'

const PLUGIN_KEY = 'acme.beacon'

function appearanceInput(mode: 'dark' | 'light') {
  const isDark = mode === 'dark'
  return {
    app: JSON.stringify({
      schemaVersion: 1,
      base: mode,
      tokens: {
        '--background': isDark ? '#111827' : '#f8fafc',
        '--foreground': isDark ? '#f9fafb' : '#0f172a'
      }
    }),
    terminal: JSON.stringify({
      schemaVersion: 1,
      mode,
      terminal: {
        background: isDark ? '#111827' : '#f8fafc',
        foreground: isDark ? '#f9fafb' : '#0f172a',
        blue: isDark ? '#60a5fa' : '#2563eb'
      }
    })
  }
}

async function createAppearanceFixture(
  initialTheme: GlobalSettings['theme'],
  overrides: Partial<GlobalSettings> = {}
) {
  const pluginsDataDir = await mkdtemp(join(tmpdir(), 'orca-plugin-appearance-'))
  onTestFinished(() => rm(pluginsDataDir, { recursive: true, force: true }))
  const plugin: ValidDiscoveredPlugin = {
    pluginKey: PLUGIN_KEY,
    rootDir: join(pluginsDataDir, 'plugin'),
    manifest: pluginManifestSchema.parse({
      manifestVersion: 1,
      id: 'beacon',
      publisher: 'acme',
      name: 'Beacon',
      version: '1.0.0',
      engines: { orca: '>=1.4.251' },
      pluginApi: 1,
      main: 'worker.js',
      capabilities: [{ kind: 'appearance:write' }]
    }),
    consentFingerprint: 'approved',
    contentHash: null,
    isDev: true
  }
  let settings: GlobalSettings = {
    ...getDefaultSettings(join(pluginsDataDir, 'home')),
    theme: initialTheme,
    terminalColorOverrides: { background: '#000000' },
    terminalColorOverridesLight: { background: '#ffffff' },
    ...overrides
  }
  const appliedUpdates: Partial<GlobalSettings>[] = []
  const service = new PluginAppearanceService({
    pluginsDataDir,
    settings: {
      getSettings: () => settings,
      updateSettings: (updates) => {
        appliedUpdates.push(updates)
        settings = { ...settings, ...updates }
      }
    },
    approved: (key) => (key === PLUGIN_KEY ? plugin : null),
    changed: () => {},
    warn: () => {}
  })
  return {
    service,
    getSettings: () => settings,
    appliedUpdates
  }
}

describe('PluginAppearanceService.apply theme mode handling', () => {
  it('keeps theme as system and updates only the matching slot when applying one variant', async () => {
    const { service, getSettings, appliedUpdates } = await createAppearanceFixture('system')
    const { revision } = service.read()

    const result = service.apply(
      PLUGIN_KEY,
      { expectedRevision: revision, ...appearanceInput('dark') },
      UNSCOPED_PLUGIN_HOST_CALL
    )

    expect(result.mode).toBe('dark')
    expect(result.themeId).toBe(`plugin:${PLUGIN_KEY}/runtime-dark`)
    expect(result.delivery).toBe('published')
    expect(appliedUpdates).toHaveLength(1)
    expect('theme' in appliedUpdates[0]).toBe(false)
    expect(getSettings().theme).toBe('system')
    expect(getSettings().pluginAppThemeDark).toBe(`plugin:${PLUGIN_KEY}/runtime-dark`)
    expect(getSettings().editorThemeDark).toBe(`plugin:${PLUGIN_KEY}/runtime-dark`)
    expect(getSettings().terminalThemeDark).toBe(`plugin:${PLUGIN_KEY}/runtime-dark`)
    expect(getSettings().terminalColorOverrides).toBeUndefined()
    expect(getSettings().pluginAppThemeLight).toBeNull()
    expect(getSettings().editorThemeLight).toBeNull()
    expect(getSettings().terminalColorOverridesLight).toEqual({ background: '#ffffff' })
  })

  it('does not flip terminalUseSeparateLightTheme when applying dark under system, and enables it for light', async () => {
    const { service, getSettings, appliedUpdates } = await createAppearanceFixture('system', {
      terminalUseSeparateLightTheme: false
    })

    const darkResult = service.apply(
      PLUGIN_KEY,
      { expectedRevision: service.read().revision, ...appearanceInput('dark') },
      UNSCOPED_PLUGIN_HOST_CALL
    )
    expect('terminalUseSeparateLightTheme' in appliedUpdates[0]).toBe(false)
    expect(getSettings().terminalUseSeparateLightTheme).toBe(false)

    service.apply(
      PLUGIN_KEY,
      { expectedRevision: darkResult.revision, ...appearanceInput('light') },
      UNSCOPED_PLUGIN_HOST_CALL
    )
    expect(appliedUpdates[1].terminalUseSeparateLightTheme).toBe(true)
    expect(getSettings().terminalUseSeparateLightTheme).toBe(true)
    expect(getSettings().theme).toBe('system')
  })

  it('retains both light and dark slots and keeps theme as system across consecutive applies', async () => {
    const { service, getSettings } = await createAppearanceFixture('system')
    const firstRev = service.read().revision

    const lightResult = service.apply(
      PLUGIN_KEY,
      { expectedRevision: firstRev, ...appearanceInput('light') },
      UNSCOPED_PLUGIN_HOST_CALL
    )
    const darkResult = service.apply(
      PLUGIN_KEY,
      { expectedRevision: lightResult.revision, ...appearanceInput('dark') },
      UNSCOPED_PLUGIN_HOST_CALL
    )

    const lightId = `plugin:${PLUGIN_KEY}/runtime-light`
    const darkId = `plugin:${PLUGIN_KEY}/runtime-dark`
    expect(lightResult.mode).toBe('light')
    expect(darkResult.mode).toBe('dark')
    expect(getSettings().theme).toBe('system')
    expect(getSettings().pluginAppThemeLight).toBe(lightId)
    expect(getSettings().editorThemeLight).toBe(lightId)
    expect(getSettings().terminalThemeLight).toBe(lightId)
    expect(getSettings().pluginAppThemeDark).toBe(darkId)
    expect(getSettings().editorThemeDark).toBe(darkId)
    expect(getSettings().terminalThemeDark).toBe(darkId)
    expect(getSettings().terminalPluginPalettes?.map((entry) => entry.id)).toEqual([
      lightId,
      darkId
    ])
    expect(service.overlayAppThemes([]).map((entry) => entry.id)).toEqual([darkId, lightId])
    expect(service.overlayTerminalThemes([]).map((entry) => entry.id)).toEqual([darkId, lightId])
  })

  it.each([
    { initialTheme: 'dark' as const, applyMode: 'light' as const, slot: 'Light' as const },
    { initialTheme: 'light' as const, applyMode: 'dark' as const, slot: 'Dark' as const }
  ])(
    'still switches explicit $initialTheme theme to $applyMode',
    async ({ initialTheme, applyMode, slot }) => {
      const { service, getSettings, appliedUpdates } = await createAppearanceFixture(initialTheme)
      const { revision } = service.read()

      const result = service.apply(
        PLUGIN_KEY,
        { expectedRevision: revision, ...appearanceInput(applyMode) },
        UNSCOPED_PLUGIN_HOST_CALL
      )

      const id = `plugin:${PLUGIN_KEY}/runtime-${applyMode}`
      expect(result.mode).toBe(applyMode)
      expect(appliedUpdates[0].theme).toBe(applyMode)
      expect(getSettings().theme).toBe(applyMode)
      expect(getSettings()[`pluginAppTheme${slot}`]).toBe(id)
      expect(getSettings()[`editorTheme${slot}`]).toBe(id)
      expect(getSettings()[`terminalTheme${slot}`]).toBe(id)
    }
  )
})
