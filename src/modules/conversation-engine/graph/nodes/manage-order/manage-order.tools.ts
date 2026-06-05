import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createOrderManagementTools() {
  return [
    tool(
      async ({ orderNumber, phone }: { orderNumber?: string; phone?: string }) => {
        return {
          message: `Looking up order...`,
          orderNumber,
          phone
        };
      },
      {
        name: 'lookup_order',
        description: 'Look up an existing order by order number or phone number.',
        schema: z.object({
          orderNumber: z.string().optional().describe('The order number (e.g., ORD-2024-00001)'),
          phone: z.string().optional().describe('Phone number used for the order'),
        }),
      }
    ),
    tool(
      async ({ orderId, reason }: { orderId: string; reason?: string }) => {
        return {
          message: `Cancelling order ${orderId}...`,
          orderId,
          reason
        };
      },
      {
        name: 'cancel_order',
        description: 'Cancel an existing order. Requires the order ID and an optional reason.',
        schema: z.object({
          orderId: z.string().describe('The internal ID of the order'),
          reason: z.string().optional().describe('Reason for cancellation'),
        }),
      }
    ),
    tool(
      async ({ orderId, productName, newQuantity }: { orderId: string; productName: string; newQuantity: number }) => {
        return {
          message: `Updating quantity of ${productName} to ${newQuantity} in order ${orderId}...`,
          orderId,
          productName,
          newQuantity
        };
      },
      {
        name: 'update_order_item_quantity',
        description: 'Update the quantity of a specific product in an existing order.',
        schema: z.object({
          orderId: z.string().describe('The internal ID of the order'),
          productName: z.string().describe('The name of the product to update'),
          newQuantity: z.number().min(1).describe('The new total quantity for this item'),
        }),
      }
    )
  ];
}
