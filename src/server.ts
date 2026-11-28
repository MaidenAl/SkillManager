import type { Plugin } from "@opencode/plugin"
import { mkdirSync, watch } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"
import { preferenceName, readPreferences, setPreference, skillKey } from "./preferences.ts"
import { Manager, type SkillSelection } from "./rpc.ts"

export default {
  id: "skillmanager",
  async setup(context) {
    const stateHome = process.env.XDG_STATE_HOME
    const directory = join(
      stateHome && isAbsolute(stateHome) ? stateHome : join(homedir(), ".local", "state"),
      "opencode", "skillmanager", "preferences",
    )
    mkdirSync(directory, { recursive: true, mode: 0o700 })

    // Register after location activation so this transform follows OpenCode's skill sources.
    // https://opencode.ai/docs/build/plugins/server#skills
    let visibility: ReturnType<typeof context.skill.transform> | undefined
    function prepare() {
      visibility ??= context.skill.transform((editor) => {
        const preferences = readPreferences(directory)
        for (const skill of editor.list()) {
          const enabled = preferences.get(skillKey(skill.path))
          if (enabled !== undefined) {
            editor.update(skill.id, (draft) => { draft.autoinvoke = enabled })
          }
        }
      }).catch((error) => {
        visibility = undefined
        throw error
      })
      return visibility
    }
    await context.session.hook("prompt", async () => { await prepare() })

    await context.rpc.register(Manager, {
      async prepare() {
        await prepare()
        return {}
      },
      async setEnabled(input, rpc) {
        await prepare()
        const { id, path, enabled } = input as SkillSelection & { enabled: boolean }
        const { data } = await context.skill.list()
        const skill = data.find((item) => item.id === id && item.path === path)
        if (!skill?.description) {
          return rpc.error("unavailable", "This skill changed or has no description. Reopen SkillManager.", {})
        }
        try {
          await setPreference(directory, skill.path, enabled)
          await context.skill.reload()
        } catch (error) {
          console.error("SkillManager: visibility update failed", error)
          return rpc.error("unavailable", "Could not update skill visibility. Reopen SkillManager to check its status.", {})
        }
        return {}
      },
    })

    // Each active location reapplies the same preferences after changes from any OpenCode process.
    const watcher = watch(directory, { persistent: false }, (_event, filename) => {
      if (!visibility || (filename && !preferenceName.test(filename))) return
      void visibility.then(() => context.skill.reload())
        .catch((error) => console.error("SkillManager: skill refresh failed", error))
    })
    watcher.on("error", (error) => console.error("SkillManager: preference watcher failed", error))
    return () => watcher.close()
  },
} satisfies Plugin.Plugin
