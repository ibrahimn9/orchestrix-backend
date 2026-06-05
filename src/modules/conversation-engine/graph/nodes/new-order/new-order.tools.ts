import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createFinishOrderingTool() {
  return tool(
    async () => {
      return {
        message: "Order items finalized. Moving to customer details collection."
      };
    },
    {
      name: 'finish_ordering',
      description: 'Call this when the customer is done adding items to their cart and is ready to checkout.',
      schema: z.object({}),
    }
  );
}
