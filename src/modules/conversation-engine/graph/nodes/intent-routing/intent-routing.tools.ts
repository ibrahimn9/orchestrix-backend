import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createSetCustomerGoalTool() {
  return tool(
    async ({ goal }: { goal: 'new_order' | 'manage_order' | 'info_query' | 'farewell' }) => {
      return {
        goal,
        message: `Customer goal set to: ${goal.replace('_', ' ')}`
      };
    },
    {
      name: 'set_customer_goal',
      description: 'Set whether the customer wants to place a new order, manage an existing one, just ask for information, or if they are finished and want to say goodbye.',
      schema: z.object({
        goal: z.enum(['new_order', 'manage_order', 'info_query', 'farewell']).describe("The customer's goal"),
      }),
    }
  );
}
