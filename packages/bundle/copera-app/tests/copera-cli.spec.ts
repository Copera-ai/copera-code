/**
 * The `copera` profile's `copera-cli` row booted through the Cordis Loader with the services it injects: the row reads
 * the CLI directory Desktop exports as `DSH_COPERA_CLI_DIR`, tells the model the CLI's absolute path in runtime context,
 * and lists the `copera` skill. Package names map to Loader builtins so the spec does not depend on built `lib/` output.
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { globSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { bundlePatchPaths, composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import CliAccounts from '@deepseek-ai/dsh-cli-account'
import * as CoperaCli from '@deepseek-ai/dsh-copera-cli'
import { PROFILE_TEMPLATES } from '@deepseek-ai/dsh-official-bundles'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SystemPrompt, { renderContextSections } from '@deepseek-ai/dsh-system-prompt'
import { ScriptedSubprocess } from '../../../connector/cli-account/tests/harness.ts'

afterEach(() => { vi.unstubAllEnvs() })

interface Row { id?: string; name?: string; config?: unknown; disabled?: unknown }

const repositoryRoot = resolve(import.meta.dirname, '../../../..')
const bundleDirs = new Map(globSync('packages/*/*/package.json', { cwd: repositoryRoot }).map((path) => {
  const manifest = JSON.parse(readFileSync(resolve(repositoryRoot, path), 'utf8')) as { name: string }
  return [manifest.name, dirname(resolve(repositoryRoot, path))]
}))

function coperaCliRow(): Row {
  const layers = PROFILE_TEMPLATES.copera!.bundles.map((name) => {
    const dir = bundleDirs.get(name)!
    const manifest = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { dsh: { bundle: { patch: string | string[] } } }
    return bundlePatchPaths(dir, manifest.dsh.bundle).flatMap(path => loadOverlayPatches('test', path))
  })
  const row = composeEntries(layers, (warning) => { throw new Error(warning) }).find(candidate => candidate.id === 'copera-cli') as Row | undefined
  expect(row?.name).toBe('@deepseek-ai/dsh-copera-cli')
  expect(row?.disabled).toBeUndefined()
  return row!
}

describe('copera-cli row of the copera profile', () => {
  it('runs the CLI from DSH_COPERA_CLI_DIR and lists the copera skill', async () => {
    const binDir = await mkdtemp(join(tmpdir(), 'dsh-copera-app-cli-'))
    onTestFinished(() => rm(binDir, { recursive: true, force: true }))
    const executable = join(binDir, process.platform === 'win32' ? 'copera.exe' : 'copera')
    await writeFile(executable, '')
    await chmod(executable, 0o755)
    vi.stubEnv('DSH_COPERA_CLI_DIR', binDir)

    const services = { skills: SkillRegistry, subprocess: ScriptedSubprocess, projections: SessionProjectionRegistry, 'system-prompt': SystemPrompt, 'cli-account': CliAccounts }
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    ctx.baseUrl = 'file:///'
    await ctx.plugin(Loader).await()
    for (const [id, module] of Object.entries(services)) ctx.loader.builtins[id] = module
    ctx.loader.builtins['copera-cli'] = CoperaCli
    await ctx.loader.root.update([
      ...Object.keys(services).map(id => ({ id, name: `cordis:${id}` })),
      { id: 'copera-cli', name: 'cordis:copera-cli', config: coperaCliRow().config },
    ])
    await ctx.loader.await()

    const context = renderContextSections(await ctx.systemPrompt.assemble())
    expect(context).toHaveLength(1)
    expect(context[0]).toMatchObject({ name: 'copera-cli:cli' })
    expect(context[0]!.text).toContain(executable)
    expect((await ctx.skills.list()).map(skill => skill.name)).toContain('copera')
  })
})
