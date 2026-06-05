import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createOrderReviewTools() {
  return [
    tool(
      async () => {
        return { message: "Displaying cart summary..." };
      },
      {
        name: 'show_cart',
        description: 'Show the current items in the shopping cart.',
        schema: z.object({}),
      }
    ),
    tool(
      async () => {
        return { message: "Order confirmed. Placing order..." };
      },
      {
        name: 'confirm_order',
        description: 'Confirm the order and place it. Call this ONLY when the customer explicitly says "yes" or "confirm" after the final readback.',
        schema: z.object({}),
      }
    )
  ];
}
