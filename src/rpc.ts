import { Rpc } from "@opencode/plugin/rpc"

const skillProperties = { id: { type: "string" }, path: { type: "string" } } as const
const failure = {
  unavailable: { type: "object", additionalProperties: false },
} as const
const emptyObject = { type: "object", additionalProperties: false } as const

export const Manager = Rpc.define({
  id: "skillmanager",
  methods: {
    prepare: { input: emptyObject, output: emptyObject, errors: {} },
    setEnabled: {
      input: {
        type: "object",
        properties: { ...skillProperties, enabled: { type: "boolean" } },
        required: ["id", "path", "enabled"],
        additionalProperties: false,
      },
      output: emptyObject,
      errors: failure,
    },
    planTrash: {
      input: {
        type: "object",
        properties: skillProperties,
        required: ["id", "path"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { target: { type: "string" }, revision: { type: "string" } },
        required: ["target", "revision"],
        additionalProperties: false,
      },
      errors: failure,
    },
    trash: {
      input: {
        type: "object",
        properties: { ...skillProperties, revision: { type: "string" } },
        required: ["id", "path", "revision"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { destination: { type: "string" } },
        required: ["destination"],
        additionalProperties: false,
      },
      errors: failure,
    },
  },
  events: {},
})

export default Manager

export type SkillSelection = { id: string; path: string }
export type TrashPreview = { target: string; revision: string }
export type TrashResult = { destination: string }
