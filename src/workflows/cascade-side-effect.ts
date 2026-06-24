import {
  createStep,
  createWorkflow,
  parallelize,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  createProductsWorkflow,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";

type Input = { tag: string };

export const cascadeSideEffectWorkflow = createWorkflow(
  "cascade-side-effect",
  function (input: Input) {
    const productTitle = transform(
      { input },
      ({ input }) =>
        `repro-${input.tag}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}`,
    );

    const variantDtos = transform({ productTitle }, ({ productTitle }) => [
      {
        title: `variant-${productTitle}-A-X`,
        options: {
          Option1: "A",
          Option2: "X",
        },
        manage_inventory: true,
      },
      {
        title: `variant-${productTitle}-B-X`,
        options: {
          Option1: "B",
          Option2: "X",
        },
        manage_inventory: true,
      },
      {
        title: `variant-${productTitle}-C-Y`,
        options: {
          Option1: "C",
          Option2: "Y",
        },
        manage_inventory: true,
      },
      {
        title: `variant-${productTitle}-A-Y`,
        options: {
          Option1: "A",
          Option2: "Y",
        },
        manage_inventory: true,
      },
    ]);

    const products = createProductsWorkflow.runAsStep({
      input: {
        products: [
          {
            title: productTitle,
            options: [
              {
                title: "Option1",
                values: ["A", "B", "C"],
              },
              {
                title: "Option2",
                values: ["X", "Y", "Z"],
              },
            ],
            variants: variantDtos,
          },
        ],
      },
    });

    const queryResult = useQueryGraphStep({
      entity: "product",
      fields: ["*", "variants.*", "categories.*", "options.*", "sales_channels.*"],
    });

    return new WorkflowResponse({ products, queryResult });
  },
);
