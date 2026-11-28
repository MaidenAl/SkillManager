import { lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path"

function contains(root: string, path: string): boolean {
  const child = relative(root, path)
  return child !== "" && child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child)
}

export function skillRoots(home: string, config: string, directory: string, project: string): string[] {
  const roots = [join(config, "skills"), join(config, "skill"), join(home, ".agents", "skills"), join(home, ".claude", "skills")]
  const location = resolve(directory)
  const boundary = contains(project, location) ? resolve(project) : location
  for (let ancestor = location; ; ancestor = dirname(ancestor)) {
    for (const source of [".opencode", ".agents", ".claude"]) roots.push(join(ancestor, source, "skills"))
    roots.push(join(ancestor, ".opencode", "skill"))
    if (ancestor === boundary) return roots
  }
}

export function trashTarget(path: string, roots: readonly string[]) {
  if (!isAbsolute(path) || extname(path) !== ".md") return
  const bundle = basename(path) === "SKILL.md"
  const target = bundle ? dirname(path) : path
  const root = roots.map((root) => resolve(root)).filter((root) => contains(root, target))
    .sort((a, b) => b.length - a.length)[0]
  if (!root || (!bundle && dirname(path) !== root)) return

  try {
    const entry = lstatSync(path)
    const source = lstatSync(target)
    if (!entry.isFile() || (bundle && !source.isDirectory())) return
    if (realpathSync(path) !== path || realpathSync(target) !== target) return
    // A checkout root is not a self-contained skill bundle.
    if (bundle && lstatSync(join(target, ".git"), { throwIfNoEntry: false })) return
    return { target, root, revision: `${entry.dev}:${entry.ino}:${entry.mtimeMs}:${source.ino}:${source.mtimeMs}` }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return
    throw error
  }
}

export function moveToTrash(plan: NonNullable<ReturnType<typeof trashTarget>>, stateDirectory: string): string {
  const trash = join(stateDirectory, "trash")
  try {
    return move(plan.target, trash)
  } catch (error) {
    // A rename cannot cross filesystems. Use a hidden directory on the source filesystem.
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error
    return move(plan.target, join(plan.root, ".skillmanager-trash"))
  }
}

function move(target: string, trash: string): string {
  mkdirSync(trash, { recursive: true, mode: 0o700 })
  if (!lstatSync(trash).isDirectory() || realpathSync(trash) !== trash) {
    throw new Error("The trash directory must be a real directory.")
  }
  const item = mkdtempSync(join(trash, "item-"))
  const original = join(item, "original.json")
  const destination = join(item, "skill", basename(target))
  try {
    mkdirSync(dirname(destination), { mode: 0o700 })
    writeFileSync(original, `${JSON.stringify({ path: target })}\n`, { flag: "wx", mode: 0o600 })
    renameSync(target, destination)
    return destination
  } catch (error) {
    if (lstatSync(original, { throwIfNoEntry: false })) unlinkSync(original)
    if (lstatSync(dirname(destination), { throwIfNoEntry: false })) rmdirSync(dirname(destination))
    rmdirSync(item)
    throw error
  }
}
