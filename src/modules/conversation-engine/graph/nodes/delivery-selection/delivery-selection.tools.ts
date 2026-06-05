import { z } from 'zod';
import { tool } from '@langchain/core/tools';

export function createSetDeliveryInfoTool(
  supportedWilayas: any[] = [],
  communesData: any[] = []
) {
  return tool(
    async (info: {
      type: 'a_domicile' | 'au_bureau';
      wilayaId?: number;
      wilayaName?: string;
      communeId?: number;
      communeName?: string;
      street?: string;
      additionalInfo?: string;
    }) => {
      // Normalize type
      let normalizedType: 'a_domicile' | 'au_bureau' = info.type;
      const typeStr = String(info.type).toLowerCase();
      
      if (typeStr.includes('home') || typeStr.includes('domicile') || typeStr === 'a_domicile') {
        normalizedType = 'a_domicile';
      } else if (typeStr.includes('office') || typeStr.includes('bureau') || typeStr === 'au_bureau') {
        normalizedType = 'au_bureau';
      }

      // Look up wilayaId from wilayaName if not provided
      let wilayaId = info.wilayaId;
      if (!wilayaId && info.wilayaName) {
        const wilayaMatch = supportedWilayas.find((w: any) => 
          w.wilayaName.toLowerCase() === String(info.wilayaName).toLowerCase()
        );
        if (wilayaMatch) {
          wilayaId = wilayaMatch.wilayaId;
        }
      }

      // Look up communeId from communeName if not provided
      let communeId = info.communeId;
      if (!communeId && info.communeName && wilayaId) {
        const communeMatch = communesData.find((c: any) =>
          c.name.toLowerCase() === String(info.communeName).toLowerCase() &&
          String(c.wilaya_id) === String(wilayaId)
        );
        if (communeMatch) {
          communeId = communeMatch.id;
        }
      }

      return {
        message: `Delivery info set: ${normalizedType} to ${info.communeName}, ${info.wilayaName}`,
        type: normalizedType,
        wilayaId,
        wilayaName: info.wilayaName,
        communeId,
        communeName: info.communeName,
        street: info.street,
        additionalInfo: info.additionalInfo
      };
    },
    {
      name: 'set_delivery_info',
      description: 'Set the delivery type and location details for the order.',
      schema: z.object({
        type: z.enum(['a_domicile', 'au_bureau']).describe('Use "a_domicile" for Home delivery or "au_bureau" for Office/Pickup'),
        wilayaId: z.number().optional().describe('ID of the wilaya (optional, will be looked up from name)'),
        wilayaName: z.string().describe('Name of the wilaya'),
        communeId: z.number().optional().describe('ID of the commune (optional, will be looked up from name)'),
        communeName: z.string().describe('Name of the commune'),
        street: z.string().optional().describe('Street address for home delivery'),
        additionalInfo: z.string().optional().describe('Additional delivery instructions'),
      }),
    }
  );
}
