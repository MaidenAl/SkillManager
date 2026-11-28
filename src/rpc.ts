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
  },
  events: {},
})

export default Manager

export type SkillSelection = { id: string; path: string }
