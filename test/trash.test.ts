import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test, { type TestContext } from "node:test"
import { moveToTrash, trashTarget } from "../src/trash.ts"

function fixture(context: TestContext) {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), "skillmanager-test-"))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const root = join(directory, "skills")
  mkdirSync(root)
  return { directory, root }
}

test("moves a bundle and its assets with a receipt, without touching sibling skills", (context) => {
  const { directory, root } = fixture(context)
  const bundle = join(root, "group", "release")
  mkdirSync(bundle, { recursive: true })
  const entry = join(bundle, "SKILL.md")
  writeFileSync(entry, "Release instructions")
  writeFileSync(join(bundle, "template.txt"), "Release template")
  const sibling = join(root, "review.md")
  writeFileSync(sibling, "Review instructions")

  const plan = trashTarget(entry, [root])
  assert.ok(plan)
  const destination = moveToTrash(plan, directory)
  assert.equal(existsSync(bundle), false)
  assert.equal(readFileSync(join(destination, "SKILL.md"), "utf8"), "Release instructions")
  assert.equal(readFileSync(join(destination, "template.txt"), "utf8"), "Release template")
  assert.deepEqual(JSON.parse(readFileSync(join(dirname(dirname(destination)), "original.json"), "utf8")), { path: bundle })
  assert.equal(readFileSync(sibling, "utf8"), "Review instructions")
  assert.equal(trashTarget(sibling, [root])?.target, sibling)
})

test("rejects moves of a skill root, checkout, symlink target, or unlisted folder", (context) => {
  const { directory, root } = fixture(context)
  const rootEntry = join(root, "SKILL.md")
  writeFileSync(rootEntry, "Root instructions")
  assert.equal(trashTarget(rootEntry, [root]), undefined)

  const external = join(directory, "outside")
  mkdirSync(external)
  const externalEntry = join(external, "SKILL.md")
  writeFileSync(externalEntry, "Keep this")
  assert.equal(trashTarget(externalEntry, [root]), undefined)
  symlinkSync(external, join(root, "linked"), "junction")
  assert.equal(trashTarget(join(root, "linked", "SKILL.md"), [root]), undefined)

  const checkout = join(root, "checkout")
  mkdirSync(checkout)
  writeFileSync(join(checkout, ".git"), "gitdir: another-checkout")
  writeFileSync(join(checkout, "SKILL.md"), "Checkout instructions")
  assert.equal(trashTarget(join(checkout, "SKILL.md"), [root]), undefined)
  assert.equal(readFileSync(externalEntry, "utf8"), "Keep this")
})
