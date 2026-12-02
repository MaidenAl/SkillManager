import type { InputRenderable, ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import type { Context } from "@opencode/plugin/tui/context"
import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { Manager, type TrashPreview, type TrashResult } from "./rpc.ts"

type Location = ReturnType<Context["data"]["location"]["default"]>
type Skill = Awaited<ReturnType<Context["client"]["skill"]["list"]>>["data"][number]
type TrashRequest = {
  id: string
  path: string
  result: Promise<{ preview: TrashPreview } | { error: unknown }>
}

export function SkillList({ context, location }: { context: Context; location: Location }) {
  const dimensions = useTerminalDimensions()
  const theme = context.theme.surface("dialog")
  const manager = context.client.rpc(Manager)
  const [skills, setSkills] = createSignal<Skill[]>()
  const [query, setQuery] = createSignal("")
  const [index, setIndex] = createSignal(0)
  const [preview, setPreview] = createSignal<Skill>()
  const [showPath, setShowPath] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [notice, setNotice] = createSignal<{ text: string; error?: boolean }>()
  const [armed, setArmed] = createSignal<TrashRequest>()
  let armTimer: ReturnType<typeof setTimeout> | undefined
  let search: InputRenderable | undefined
  let list: ScrollBoxRenderable | undefined
  let contents: ScrollBoxRenderable | undefined

  const filtered = createMemo(() => {
    const needle = query().trim().toLowerCase()
    return (skills() ?? []).filter((skill) =>
      [skill.id, skill.name, skill.path].some((value) => value.toLowerCase().includes(needle)),
    )
  })
  const selected = () => filtered()[index()]
  const rowID = (skill: Skill) => `skillmanager-row:${skill.id}`
  const listHeight = () => {
    const height = dimensions().height
    const pathSpace = showPath() && selected() ? 5 : 0
    const confirmationSpace = armed() ? 2 : 0
    const noticeSpace = notice() ? 4 : 0
    const available = Math.min(height * 0.55, height - 9 - pathSpace - confirmationSpace - noticeSpace)
    return Math.min(filtered().length * 2, Math.max(2, Math.floor(available / 2) * 2))
  }

  function report(error: unknown, fallback: string) {
    setNotice({ text: error instanceof Error ? error.message : fallback, error: true })
  }

  onMount(async () => {
    try {
      await manager.prepare({}, { location })
      const { data } = await context.client.skill.list({ location })
      setSkills(data.toSorted((left, right) => left.id.localeCompare(right.id)))
    } catch (error) {
      setSkills([])
      report(error, "Unable to load skills.")
    }
  })

  function disarm() {
    clearTimeout(armTimer)
    setArmed(undefined)
  }
  onCleanup(() => clearTimeout(armTimer))

  function selectRow(next: number) {
    if (next !== index()) {
      disarm()
      setNotice(undefined)
      setIndex(next)
    }
    const skill = selected()
    if (skill) list?.scrollChildIntoView(rowID(skill))
  }

  async function change(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setNotice(undefined)
    try {
      await action()
      context.data.location.skill.invalidate(location)
    } catch (error) {
      report(error, fallback)
    } finally {
      setBusy(false)
    }
  }

  async function toggle() {
    const skill = selected()
    if (!skill || busy()) return
    disarm()
    if (!skill.description) {
      setNotice({ text: "This skill needs a description before it can be enabled." })
      return
    }
    const enabled = skill.autoinvoke === false
    await change(async () => {
      await manager.setEnabled({ id: skill.id, path: skill.path, enabled }, { location })
      setSkills((previous) => previous?.map((item) => item === skill ? { ...item, autoinvoke: enabled } : item))
    }, "Unable to change skill visibility.")
  }

  async function trash() {
    const skill = selected()
    if (!skill || busy()) return
    const selection = { id: skill.id, path: skill.path }
    const request = armed()
    if (request?.id === skill.id && request.path === skill.path) {
      disarm()
      await change(async () => {
        const plan = await request.result
        if ("error" in plan) throw plan.error
        const { destination } = await manager.trash({ ...selection, revision: plan.preview.revision }, { location }) as TrashResult
        setSkills((previous) => previous?.filter((item) => item.path !== skill.path))
        selectRow(Math.max(0, Math.min(index(), filtered().length - 1)))
        setNotice({ text: `Moved to trash: ${destination}` })
      }, "Unable to move the skill to trash.")
      return
    }

    setNotice(undefined)
    disarm()
    const result = manager.planTrash(selection, { location }).then(
      (value) => ({ preview: value as TrashPreview }),
      (error: unknown) => ({ error }),
    )
    const nextRequest = { ...selection, result }
    setArmed(nextRequest)
    selectRow(index())
    armTimer = setTimeout(disarm, 5000)
    const plan = await result
    if (armed() !== nextRequest) return
    if ("error" in plan) {
      disarm()
      report(plan.error, "This skill cannot be moved to trash.")
    }
  }

  context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: preview() ? [
      { bind: "up", run: () => contents?.scrollBy(-1) },
      { bind: "down", run: () => contents?.scrollBy(1) },
      { bind: "pageup", run: () => contents?.scrollBy(-1, "viewport") },
      { bind: "pagedown", run: () => contents?.scrollBy(1, "viewport") },
      { bind: "escape", run: () => {
        setPreview(undefined)
        selectRow(index())
      } },
    ] : [
      { bind: "up", run: () => selectRow(Math.max(0, index() - 1)) },
      { bind: "down", run: () => selectRow(Math.min(index() + 1, Math.max(0, filtered().length - 1))) },
      { bind: "return", run: (_input, event) => {
        if (event?.repeated) return
        disarm()
        setPreview(selected())
      } },
      { bind: "escape", run: () => context.ui.dialog.clear() },
      { bind: "ctrl+e", run: (_input, event) => { if (!event?.repeated) return toggle() } },
      { bind: "ctrl+p", run: (_input, event) => {
        if (event?.repeated) return
        disarm()
        setShowPath((visible) => !visible)
        selectRow(index())
      } },
      { bind: "ctrl+d", run: (_input, event) => { if (!event?.repeated) return trash() } },
    ],
  }))

  const listView = (
    <box
      visible={!preview()}
      maxHeight={Math.max(10, dimensions().height - 2)}
      padding={1}
      gap={1}
      flexDirection="column"
      backgroundColor={theme.background.base}
    >
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text.base}><b>SkillManager</b></text>
        <text fg={theme.text.muted}>Esc close</text>
      </box>
      <input
        ref={search}
        focused={!preview()}
        placeholder="Search by name, ID, or path"
        textColor={theme.text.base}
        placeholderColor={theme.text.muted}
        onInput={(value) => {
          disarm()
          setNotice(undefined)
          setQuery(value)
          setIndex(0)
          list?.scrollTo(0)
        }}
      />
      <Show when={filtered().length > 0} fallback={
        <text fg={theme.text.muted}>
          {!skills() ? "Loading skills…" : query() ? "No matching skills." : "No skills to show."}
        </text>
      }>
        <scrollbox
          ref={list}
          minHeight={2}
          flexShrink={1}
          height={listHeight()}
        >
          <For each={filtered()}>{(skill, row) => {
            const active = () => index() === row()
            return (
              <box
                id={rowID(skill)}
                height={2}
                flexDirection="column"
                flexShrink={0}
                paddingX={1}
                backgroundColor={active() ? theme.background.raised.high : undefined}
                onMouseDown={(event) => {
                  if (event.button !== 0) return
                  selectRow(row())
                  search?.focus()
                }}
              >
                <box height={1} flexShrink={0} flexDirection="row" justifyContent="space-between" gap={1}>
                  <box flexDirection="row" minWidth={0} flexShrink={1} gap={1}>
                    <text width={1} flexShrink={0} fg={theme.text.base}>{active() ? ">" : " "}</text>
                    <text flexShrink={1} wrapMode="none" truncate fg={theme.text.base}>
                      <b>{skill.name === skill.id ? skill.id : `${skill.name} (${skill.id})`}</b>
                    </text>
                  </box>
                  <text flexShrink={0} fg={theme.text.muted}>
                    {!skill.description ? "No description" : skill.autoinvoke === false ? "Disabled" : "Enabled"}
                  </text>
                </box>
                <text height={1} paddingLeft={2} wrapMode="none" truncate fg={theme.text.muted}>
                  {skill.path.includes("://") ? skill.path : context.ui.format.path(skill.path)}
                </text>
              </box>
            )
          }}</For>
        </scrollbox>
      </Show>
      <Show when={showPath() && selected()}>{(skill) => (
        <box flexDirection="column" flexShrink={0}>
          <text fg={theme.text.muted}>Full path</text>
          <text wrapMode="char" selectable fg={theme.text.base}>{skill().path}</text>
        </box>
      )}</Show>
      <Show when={armed()}>
        <text flexShrink={0} wrapMode="word" fg={theme.text.feedback.warning.base}>
          Press Ctrl+D again to move {selected()?.id} to trash.
        </text>
      </Show>
      <Show when={notice()}>{(item) => (
        <text flexShrink={0} wrapMode="char" selectable fg={item().error ? theme.text.feedback.error.base : theme.text.base}>
          {item().text}
        </text>
      )}</Show>
      <text flexShrink={0} wrapMode="word" fg={theme.text.muted}>
        ↑/↓ Select   Enter View   Ctrl+E Toggle   Ctrl+P Full path   Ctrl+D twice Trash
      </text>
    </box>
  )

  return (
    <>
      {listView}
      <Show when={preview()}>{(skill) => (
        <box padding={1} gap={1} flexDirection="column" backgroundColor={theme.background.base}>
          <text wrapMode="none" truncate fg={theme.text.base}><b>{skill().id}</b></text>
          <scrollbox ref={contents} minHeight={1} maxHeight={Math.max(1, dimensions().height - 8)}>
            <text flexShrink={0} wrapMode="word" selectable fg={theme.text.base}>
              {skill().content.trim() ? skill().content : "This skill has no contents."}
            </text>
          </scrollbox>
          <text wrapMode="word" fg={theme.text.muted}>↑/↓ or PgUp/PgDn scroll   Esc back to list</text>
        </box>
      )}</Show>
    </>
  )
}
