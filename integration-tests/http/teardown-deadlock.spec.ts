import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

jest.setTimeout(120_000) // optional; remove if not needed

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("test-runner reset race repro", () => {
      const countProducts = async () => {
        const productModule: any = getContainer().resolve(Modules.PRODUCT)
        const [, count] = await productModule.listAndCountProducts()
        return count
      }

      for (let i = 0; i < 30; i++) {
        it(`trigger #${i}: emits payment.captured`, async () => {
          const res = await api.post("/trigger-emit", {})
          expect(res.status).toEqual(200)
          // No assertion on the subscriber side effects.
        })

        it(`clean #${i}: database starts empty after restore`, async () => {
          // beforeEach restored the DB from the template, so this MUST be 0.
          // A cascade workflow from the previous "trigger" test that the afterEach
          // wait failed to drain can write a product into the restored DB.
          expect(await countProducts()).toEqual(0)
        })
      }
    })
  },
})