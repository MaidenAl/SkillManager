import { Plugin } from "@opencode/plugin/tui"
import { Manager, type TrashPreview, type TrashResult } from "./rpc.ts"

export default Plugin.define({
  id: "skillmanager",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "skillmanager.open",
        title: "SkillManager",
        group: "Skills",
        palette: true,
        slash: { name: "skillmanager" },
        async run() {
          const dialog = context.ui.dialog
          const location = context.location ?? context.data.location.default()
          const manager = context.client.rpc(Manager)
          try {
            await manager.prepare({}, { location })
            let current: string | undefined
            const trashedPaths = new Set<string>()
            while (true) {
              const response = await context.client.skill.list({ location })
              // The filesystem watcher may take a moment to remove the trashed source.
              const data = response.data.filter((skill) => !trashedPaths.has(skill.path))
              if (data.length === 0) {
                await dialog.alert({ title: "SkillManager", message: "No skills found at this location." })
                return
              }
              const options = data.toSorted((left, right) => left.id.localeCompare(right.id)).map((skill) => ({
                title: skill.name === skill.id ? skill.id : `${skill.name} (${skill.id})`,
                description: skill.path,
                category: !skill.description ? "No description" : skill.autoinvoke === false ? "Disabled" : "Enabled",
                value: String(skill.id),
              }))
              const id = await dialog.select({ title: "SkillManager", options, current })
              const skill = data.find((item) => item.id === id)
              if (!skill) return
              current = id
              const enabled = skill.autoinvoke !== false
              const selection = { id: skill.id, path: skill.path }
              const action = await dialog.select({
                title: skill.name,
                options: [
                  { title: "Show full path", description: skill.path, value: "path" },
                  {
                    title: enabled ? "Disable automatic discovery" : "Enable automatic discovery",
                    description: skill.description ? `You can still invoke @${skill.id} explicitly.` : "This skill has no description.",
                    value: "toggle",
                    disabled: !skill.description,
                  },
                  { title: "Delete (move to trash)", value: "trash", disabled: skill.path.startsWith("skill://") },
                ],
              })
              if (action === "path") await dialog.alert({ title: skill.name, message: skill.path })
              if (action === "toggle") {
                await manager.setEnabled({ ...selection, enabled: !enabled }, { location })
                context.data.location.skill.invalidate(location)
              }
              if (action === "trash") {
                const preview = await manager.planTrash(selection, { location }) as TrashPreview
                const confirmed = await dialog.confirm({
                  title: `Delete ${skill.name}?`,
                  message: `Move to recoverable trash:\n${preview.target}`,
                  label: { confirm: "Move to trash", cancel: "Cancel" },
                })
                if (!confirmed) continue
                const result = await manager.trash({ ...selection, revision: preview.revision }, { location }) as TrashResult
                trashedPaths.add(skill.path)
                context.data.location.skill.invalidate(location)
                await dialog.alert({ title: "Moved to trash", message: result.destination })
                current = undefined
              }
            }
          } catch (error) {
            context.ui.toast.show({
              title: "SkillManager",
              message: error instanceof Error ? error.message : "Unable to list skills.",
              variant: "error",
            })
          }
        },
      }],
    }))
  },
})
