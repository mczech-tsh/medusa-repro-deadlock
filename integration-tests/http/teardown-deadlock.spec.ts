import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { setTimeout } from "timers/promises"

jest.setTimeout(120_000) // optional; remove if not needed

medusaIntegrationTestRunner({
  env: {},
  testSuite: ({ api }) => {
    describe("teardown deadlock repro", () => {
      // Many cases, each emits payment.captured and asserts only on the response.
      // The fan-out subscribers run cascade workflows that race the afterEach TRUNCATE.
      for (let i = 0; i < 10; i++) {
        it(`case ${i}: triggers payment.captured and asserts the response only`, async () => {
          const res = await api.post("/trigger-emit", {})
          expect(res.status).toEqual(200)
          expect(res.data.triggered?.id).toBeTruthy()
        })
      }
    })
  },
})