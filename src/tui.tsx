import { Plugin } from "@opencode/plugin/tui"
import { SkillList } from "./skill-list.tsx"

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
        run() {
          const dialog = context.ui.dialog
          const location = context.location ?? context.data.location.default()
          dialog.show(() => <SkillList context={context} location={location} />)
          dialog.set({ size: "xlarge", centered: true })
        },
      }],
    }))
  },
})
