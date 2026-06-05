import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createCustomerTools() {
  return [
    tool(
      async ({ phone }: { phone: string }) => {
        return {
          message: `Searching for customer with phone ${phone}...`,
          found: false, // Service will handle actual lookup in node
          phone
        };
      },
      {
        name: 'lookup_customer',
        description: 'Look up a customer by their phone number. Only call this when the customer has provided a REAL phone number.',
        schema: z.object({
          phone: z.string().regex(/^[0-9+ ]+$/, 'Must be a valid numeric phone number').describe('The actual numeric phone number provided by the customer. DO NOT use placeholders like "phone number".'),
        }),
      }
    ),
    tool(
      async ({ name, phone }: { name: string; phone: string }) => {
        return {
          message: `Registering new customer: ${name} (${phone})`,
          name,
          phone
        };
      },
      {
        name: 'register_customer',
        description: 'Register a new customer. ONLY call this when you have BOTH the full name AND a REAL numeric phone number.',
        schema: z.object({
          name: z.string().describe('Customer full name'),
          phone: z.string().regex(/^[0-9+ ]+$/, 'Must be a valid numeric phone number').describe('The actual numeric phone number provided by the customer. DO NOT use placeholders like "phone number".'),
        }),
      }
    )
  ];
}
