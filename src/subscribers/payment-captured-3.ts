import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { cascadeSideEffectWorkflow } from "../workflows/cascade-side-effect"

export default async function paymentCapturedHandler3({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  await cascadeSideEffectWorkflow(container).run({
    input: { tag: `s3-${event.data.id}` },
  })
}

export const config: SubscriberConfig = {
  event: "payment.captured",
}