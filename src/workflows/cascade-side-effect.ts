import {
  createWorkflow,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { createProductsWorkflow } from "@medusajs/core-flows"

type Input = { tag: string }

export const cascadeSideEffectWorkflow = createWorkflow(
  "cascade-side-effect",
  function (input: Input) {
    const productsInput = transform({ input }, ({ input }) => ({
      products: [
        {
          title: `repro-${input.tag}-${Date.now()}`,
          status: "published" as const,
          options: [{ title: "Size", values: ["S", "M", "L"] }],
          variants: [
            { title: "S", options: { Size: "S" }, prices: [] },
            { title: "M", options: { Size: "M" }, prices: [] },
            { title: "L", options: { Size: "L" }, prices: [] },
          ],
        },
      ],
    }))

    // invoking `createProductsWorkflow` as it writes to multiple related tables
    const created = createProductsWorkflow.runAsStep({ input: productsInput })
    return new WorkflowResponse(created)
  }
)