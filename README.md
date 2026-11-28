# SkillManager for OpenCode

SkillManager adds a searchable skill list to the OpenCode V2 TUI. It shows the
skills OpenCode resolves for the current project, including global skills.

## Use

Type `/skillmanager`, or press **Ctrl+P** and select **SkillManager**. Pick a skill
to see its full path, change its visibility, or delete it.

- **Disable automatic discovery** hides the skill's name and description from the
  model. You can still invoke it with `@skill-id`, subject to OpenCode's skill
  permissions. Enabling it makes it discoverable again if it has a description.
- **Delete (move to trash)** asks for confirmation and shows the file or directory
  it will move. It moves a flat skill file or an entire `SKILL.md` bundle,
  including its supporting files. Built-ins, HTTP catalogs, and symlinked paths
  are not deletable through SkillManager.

Visibility preferences are stored per source path, without editing `SKILL.md`.
Changing a global skill affects every project that uses that source. A project
with its own skill under the same ID uses its own setting.

## Recover a deleted skill

The confirmation result shows where the skill was moved. To recover it, move the
item in the trash entry's `skill/` directory back to the path in the adjacent
`original.json`. If something already exists at the original path, check it
before moving the trashed copy.

The trash is normally at `~/.local/state/opencode/skillmanager/trash` (or under
`$XDG_STATE_HOME`). When the source is on another filesystem, the plugin uses
`.skillmanager-trash` inside the source's skill root instead.

## Install

Requires OpenCode V2. Tested with **2.4.2**. Run `npm ci --ignore-scripts` in this
repository, then append its absolute directory to `plugins` in your global
`~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": ["/absolute/path/to/SkillManager"]
}
```

Keep any existing entries. Use `/reload` in an open TUI if the command hasn't
appeared yet.

Delete works in OpenCode's standard global and project skill directories. To
allow deletion in a custom local directory already listed in OpenCode's `skills`
config, add an absolute `trashRoots` entry to the plugin options:

```jsonc
{
  "plugins": [
    {
      "package": "/absolute/path/to/SkillManager",
      "options": { "trashRoots": ["/absolute/path/to/local-skills"] }
    }
  ]
}
```

The plugin uses OpenCode's [TUI command and dialog API](https://opencode.ai/docs/build/plugins/cli)
and [skill transforms](https://opencode.ai/docs/build/plugins/server#skills) for
visibility. To check the project with Node.js 24, run `npm run check` and `npm test`.
