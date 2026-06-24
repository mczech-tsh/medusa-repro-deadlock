import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { cascadeSideEffectWorkflow } from "../workflows/cascade-side-effect"

export default async function paymentCapturedHandler2({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  await cascadeSideEffectWorkflow(container).run({
    input: { tag: `s2-${event.data.id}` },
  })
}

export const config: SubscriberConfig = {
  event: "payment.captured",
}