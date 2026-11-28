import { createHash, randomUUID } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

export const preferenceName = /^[a-f0-9]{64}$/

export function skillKey(path: string): string {
  return createHash("sha256").update(path).digest("hex")
}

export function readPreferences(directory: string): Map<string, boolean> {
  const preferences = new Map<string, boolean>()
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !preferenceName.test(entry.name)) continue
    const value = readFileSync(join(directory, entry.name), "utf8")
    if (value === "on" || value === "off") preferences.set(entry.name, value === "on")
  }
  return preferences
}

export async function setPreference(directory: string, path: string, enabled: boolean): Promise<void> {
  const temporary = join(directory, `.${randomUUID()}`)
  await writeFile(temporary, enabled ? "on" : "off", { flag: "wx", mode: 0o600 })
  try {
    await rename(temporary, join(directory, skillKey(path)))
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}
