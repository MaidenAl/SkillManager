import { Plugin } from "@opencode/plugin/tui"

export default Plugin.define({
  id: "skillmanager",
  setup(context) {
    context.keymap.layer(() => ({
      commands: [{
        id: "skillmanager.open",
        title: "SkillManager",
        group: "Skills",
        palette: true,
        slash: { name: "skillmanager" },
        async run() {
          const dialog = context.ui.dialog
          const location = context.location ?? context.data.location.default()
          try {
            const { data } = await context.client.skill.list({ location })
            if (data.length === 0) {
              await dialog.alert({ title: "SkillManager", message: "No skills found at this location." })
              return
            }
            const options = data.toSorted((left, right) => left.id.localeCompare(right.id)).map((skill) => ({
              title: skill.name === skill.id ? skill.id : `${skill.name} (${skill.id})`,
              description: skill.path,
              value: skill,
            }))
            let current: (typeof data)[number] | undefined
            while (true) {
              const skill = await dialog.select({ title: "SkillManager", options, current })
              if (!skill) return
              current = skill
              await dialog.alert({ title: String(skill.name), message: String(skill.path) })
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
