import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { cascadeSideEffectWorkflow } from "../workflows/cascade-side-effect"

export default async function paymentCapturedHandler1({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  await cascadeSideEffectWorkflow(container).run({
    input: { tag: `s1-${event.data.id}` },
  })
}

export const config: SubscriberConfig = {
  event: "payment.captured",
}