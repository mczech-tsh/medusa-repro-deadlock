import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/core-flows"

type Input = { id: string }

export const emitPaymentCapturedWorkflow = createWorkflow(
  "emit-payment-captured",
  function (input: Input) {
    emitEventStep({
      eventName: "payment.captured",
      data: { id: input.id },
    })
    return new WorkflowResponse({ id: input.id })
  }
)