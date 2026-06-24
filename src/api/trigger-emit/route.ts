import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { emitPaymentCapturedWorkflow } from "../../workflows/emit-payment-captured"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const id = `pay_${Date.now()}_${Math.random().toString(36).slice(2)}`
  const { result } = await emitPaymentCapturedWorkflow(req.scope).run({
    input: { id },
  })
  res.json({ triggered: result })
}