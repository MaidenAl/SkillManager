import type { Plugin } from "@opencode/plugin"
import { mkdirSync, watch } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"
import { preferenceName, readPreferences, setPreference, skillKey } from "./preferences.ts"
import { Manager, type SkillSelection } from "./rpc.ts"
import { moveToTrash, skillRoots, trashTarget } from "./trash.ts"

export default {
  id: "skillmanager",
  async setup(context) {
    const home = homedir()
    const stateHome = process.env.XDG_STATE_HOME
    const state = join(
      stateHome && isAbsolute(stateHome) ? stateHome : join(home, ".local", "state"),
      "opencode", "skillmanager",
    )
    const directory = join(state, "preferences")
    const configHome = process.env.XDG_CONFIG_HOME
    const config = join(configHome && isAbsolute(configHome) ? configHome : join(home, ".config"), "opencode")
    const roots = skillRoots(home, config, context.location.directory, context.location.project.directory)
    if (process.env.OPENCODE_CONFIG_DIR && isAbsolute(process.env.OPENCODE_CONFIG_DIR)) {
      roots.push(join(process.env.OPENCODE_CONFIG_DIR, "skills"), join(process.env.OPENCODE_CONFIG_DIR, "skill"))
    }
    const additionalRoots = context.options.trashRoots
    if (Array.isArray(additionalRoots)) {
      roots.push(...additionalRoots.filter((root): root is string => typeof root === "string" && isAbsolute(root)))
    }
    mkdirSync(directory, { recursive: true, mode: 0o700 })

    // Register after location activation so this transform follows OpenCode's skill sources.
    // https://opencode.ai/docs/build/plugins/server#skills
    let visibility: ReturnType<typeof context.skill.transform> | undefined
    function ensureVisibility() {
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
    await context.session.hook("prompt", async () => { await ensureVisibility() })

    async function selectedSkill({ id, path }: SkillSelection) {
      const { data } = await context.skill.list()
      return data.find((item) => item.id === id && item.path === path)
    }

    await context.rpc.register(Manager, {
      async prepare() {
        await ensureVisibility()
        return {}
      },
      async setEnabled(input, rpc) {
        await ensureVisibility()
        const { id, path, enabled } = input as SkillSelection & { enabled: boolean }
        const skill = await selectedSkill({ id, path })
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
      async planTrash(input, rpc) {
        const skill = await selectedSkill(input as SkillSelection)
        try {
          const plan = skill && trashTarget(skill.path, roots)
          if (plan) return { target: plan.target, revision: plan.revision }
        } catch (error) {
          console.error("SkillManager: could not check skill path", error)
        }
        return rpc.error("unavailable", "Only regular local skill files and bundles in supported skill folders can be moved to trash.", {})
      },
      async trash(input, rpc) {
        const selection = input as SkillSelection & { revision: string }
        const skill = await selectedSkill(selection)
        let destination
        try {
          const plan = skill && trashTarget(skill.path, roots)
          if (!plan || plan.revision !== selection.revision) {
            return rpc.error("unavailable", "The skill changed or moved. Review it again before deleting.", {})
          }
          destination = moveToTrash(plan, state)
        } catch (error) {
          console.error("SkillManager: move to trash failed", error)
          return rpc.error("unavailable", "Could not move the skill to trash.", {})
        }
        return { destination }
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
