import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase, DeliveryInfo } from '../../state';
import { ConversationContext } from '../../context';
import { buildDeliverySelectionPrompt } from './delivery-selection.prompt';
import { safeTruncateMessages } from '../shared/utils';
import { createSetDeliveryInfoTool } from './delivery-selection.tools';
import { communesData } from '../../../../customers/data/communes';
import { wilayasData } from '../../../../customers/data/wilayas';
import {
  createSearchProductsTool,
  createGetProductDetailsTool,
  createAddToCartTool,
  createRemoveFromCartTool,
  createModifyCartItemTool,
  CartToolDeps
} from '../../../tools/cart-tools';

export async function deliverySelectionNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, productsService, debugLog } = config.configurable;

  debugLog?.(`Entering deliverySelectionNode`, { incomingCartLength: state.cart?.length || 0, incomingCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  const products = await productsService.findAll(store.owner, config.configurable.storeId);
  const cart: any[] = [...state.cart];
  const cartDeps: CartToolDeps = {
    cart,
    products,
    refKeyMap: state.refKeyMap,
  };

  // Try to detect selected wilaya from messages or state to provide commune list
  let allowedCommunes: any[] = [];
  const allMessages = state.messages.map(m => String(m.content).toLowerCase());
  
  // 1. Try to get from already set deliveryInfo
  let selectedWilaya: any = null;
  if (state.deliveryInfo?.wilayaId) {
    const currentWilayaId = state.deliveryInfo.wilayaId;
    selectedWilaya = store.supportedWilayas?.find((w: any) => 
      Number(w.wilayaId) === Number(currentWilayaId)
    );
  }

  // 2. Fallback: Detect from message history
  if (!selectedWilaya) {
    // 2a. Check for direct Wilaya mention
    selectedWilaya = store.supportedWilayas?.find((w: any) => {
      const wilayaData = (wilayasData as any[]).find(wd => String(wd.code) === String(w.wilayaId));
      return allMessages.some(msg => 
        msg.includes(w.wilayaName.toLowerCase()) || 
        (wilayaData?.ar_name && msg.includes(wilayaData.ar_name.toLowerCase()))
      );
    });

    // 2b. If no Wilaya mentioned, check if a Commune from a supported Wilaya was mentioned
    if (!selectedWilaya) {
      const supportedWilayaIds = store.supportedWilayas?.map((w: any) => String(w.wilayaId)) || [];
      const mentionedCommune = communesData.find(c => {
        if (!supportedWilayaIds.includes(String(c.wilaya_id))) return false;
        const communeLower = c.name.toLowerCase();
        const arCommuneLower = c.ar_name ? c.ar_name.toLowerCase() : null;
        return allMessages.some(msg => 
          msg.includes(communeLower) || (arCommuneLower && msg.includes(arCommuneLower))
        );
      });

      if (mentionedCommune) {
        selectedWilaya = store.supportedWilayas?.find((w: any) => 
          String(w.wilayaId) === String(mentionedCommune.wilaya_id)
        );
      }
    }
  }

  if (selectedWilaya) {
    allowedCommunes = communesData
      .filter((c: any) => String(c.wilaya_id) === String(selectedWilaya.wilayaId))
      .sort((a, b) => a.name.localeCompare(b.name)); // Sort alphabetically to help LLM scan efficiently
  }

  const deliveryTool = createSetDeliveryInfoTool(store.supportedWilayas || [], communesData);
  const cartTools = [
    createSearchProductsTool(cartDeps),
    createGetProductDetailsTool(cartDeps),
    createAddToCartTool(cartDeps),
    createRemoveFromCartTool(cartDeps),
    createModifyCartItemTool(cartDeps),
  ];

  const tools = [deliveryTool, ...cartTools];
  const boundLlm = (llm as any).bindTools(tools);

  const prompt = buildDeliverySelectionPrompt(
    store.name,
    store.supportedWilayas || [],
    agent.language,
    state.transitionContext,
    allowedCommunes,
    config.configurable.promptOverrides?.['delivery_selection'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Truncate message history safely to reduce token usage
  const recentMessages = safeTruncateMessages(state.messages, 8);
  let currentMessages = [new SystemMessage(prompt), ...recentMessages];

  let response: any;
  try {
    response = await boundLlm.invoke(currentMessages);
  } catch (error: any) {
    console.error(`deliverySelectionNode: LLM invocation failed`, { error: error.message });
    throw error;
  }

  const allGeneratedMessages = [response];
  let nextPhase = ConversationPhase.DELIVERY_SELECTION;
  let transitionCtx = state.transitionContext;
  let deliveryInfo = state.deliveryInfo;
  let deliveryFee = state.deliveryFee;

  // Tool call loop: handles premature tool calls by rejecting and re-invoking
  let loopCount = 0;
  while (response.tool_calls && response.tool_calls.length > 0 && loopCount < 3) {
    loopCount++;
    let rejected = false;

    for (const tc of response.tool_calls) {
      if (tc.name === 'set_delivery_info') {
        const info = tc.args as DeliveryInfo;

        // ── VALIDATION: Verify the user actually provided commune and delivery type ──
        // Extract only what the USER said (HumanMessages)
        const userMessages = state.messages
          .filter(m => m._getType() === 'human')
          .map(m => String(m.content).toLowerCase());

        // Check 1: communeName must not be empty
        if (!info.communeName || info.communeName.trim() === '') {
          debugLog?.(`deliverySelectionNode: REJECTED (missing communeName)`, { args: tc.args });
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `ERROR: communeName is missing. You MUST ask the customer for their commune before calling this tool.`
          }));
          rejected = true;
          continue;
        }

        // Check 2: Did the user actually mention this commune?
        const communeLower = info.communeName.trim().toLowerCase();
        
        // Find the commune in our data to get its Arabic name too
        const communeObj = communesData.find(c => 
          c.name.toLowerCase() === communeLower || 
          (c.ar_name && c.ar_name.toLowerCase() === communeLower)
        );

        const userMentionedCommune = userMessages.some(msg => {
          const mentionedLatin = msg.includes(communeLower);
          const mentionedArabic = communeObj?.ar_name ? msg.includes(communeObj.ar_name.toLowerCase()) : false;
          return mentionedLatin || mentionedArabic;
        });

        if (!userMentionedCommune) {
          debugLog?.(`deliverySelectionNode: REJECTED (commune "${info.communeName}" not found in user messages)`, { args: tc.args, userMessages, ar_name: communeObj?.ar_name });
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `ERROR: The customer never mentioned the commune "${info.communeName}". You are guessing. You MUST ask the customer "What is your commune?" and wait for their answer. Do NOT guess or assume.`
          }));
          rejected = true;
          continue;
        }

        // Check 2b: Is the commune in a supported wilaya?
        const supportedWilayaIds = store.supportedWilayas?.map((w: any) => String(w.wilayaId)) || [];
        const communeInSupportedWilaya = communeObj
          ? supportedWilayaIds.includes(String(communeObj.wilaya_id))
          : false;

        if (!communeInSupportedWilaya) {
          // Also try a loose match (user might have typed a partial name)
          const looseMatch = communesData.find(c => {
            if (!supportedWilayaIds.includes(String(c.wilaya_id))) return false;
            return c.name.toLowerCase().includes(communeLower) || communeLower.includes(c.name.toLowerCase());
          });

          if (!looseMatch) {
            debugLog?.(`deliverySelectionNode: REJECTED (commune "${info.communeName}" not in supported wilayas)`, { args: tc.args });
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `ERROR: The commune "${info.communeName}" is not in any of our supported wilayas (${store.supportedWilayas?.map((w: any) => w.wilayaName).join(', ')}). Inform the customer politely that we don't currently deliver there and ask if they have another location.`
            }));
            rejected = true;
            continue;
          }
        }

        // Check 3: Did the user express a delivery type preference?
        const deliveryTypeKeywords = {
          a_domicile: ['home', 'domicile', 'maison', 'a_domicile', 'à domicile', 'المنزل', 'دار', 'دوميسيل'],
          au_bureau: ['office', 'bureau', 'pickup', 'au_bureau', 'au bureau', 'المكتب', 'مكتب', 'بيرو'],
        };
        const allDeliveryKeywords = [...deliveryTypeKeywords.a_domicile, ...deliveryTypeKeywords.au_bureau];
        const userMentionedDeliveryType = userMessages.some(msg =>
          allDeliveryKeywords.some(kw => msg.includes(kw))
        );
        if (!userMentionedDeliveryType) {
          debugLog?.(`deliverySelectionNode: REJECTED (delivery type not chosen by user)`, { args: tc.args, userMessages });
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `ERROR: The customer has not chosen a delivery type yet. You MUST present the two options (Home Delivery and Office/Pickup) with their prices and ask which they prefer. Do NOT guess.`
          }));
          rejected = true;
          continue;
        }

        // Calculate delivery fee
        // The LLM may pass wilayaName but not wilayaId, so we need to resolve it
        let fee = 0;
        let wilayaConfig = store.supportedWilayas?.find((w: any) => Number(w.wilayaId) === Number(info.wilayaId));

        // Fallback: look up by wilayaName if wilayaId didn't match
        if (!wilayaConfig && info.wilayaName) {
          const nameLower = String(info.wilayaName).toLowerCase();
          wilayaConfig = store.supportedWilayas?.find((w: any) => {
            if (w.wilayaName.toLowerCase() === nameLower) return true;
            // Also check if the passed name is the Arabic name for this wilaya
            const wd = (wilayasData as any[]).find(d => String(d.code) === String(w.wilayaId));
            return wd?.ar_name && wd.ar_name.toLowerCase() === nameLower;
          });
        }

        if (wilayaConfig) {
          fee = info.type === 'a_domicile' ? Number(wilayaConfig.homePriceDA) : Number(wilayaConfig.officePriceDA);
        }

        debugLog?.(`deliverySelectionNode: set_delivery_info tool`, { type: info.type, wilayaId: info.wilayaId, wilayaName: info.wilayaName, communeName: info.communeName, calculatedFee: fee, wilayaConfig: wilayaConfig ? { wilayaId: wilayaConfig.wilayaId, homePriceDA: wilayaConfig.homePriceDA, officePriceDA: wilayaConfig.officePriceDA } : 'not found' });

        deliveryInfo = info;
        deliveryFee = fee;

        allGeneratedMessages.push(new ToolMessage({
          tool_call_id: tc.id,
          name: tc.name,
          content: `Delivery information saved. Fee: ${fee} DA.`
        }));

        nextPhase = ConversationPhase.ORDER_REVIEW;
        transitionCtx = `Delivery set to ${info.communeName}. Fee: ${fee} DA. Proceeding to review.`;
      } else {
        // Handle Cart Tools
        const tool = cartTools.find(t => t.name === tc.name);
        if (tool) {
          try {
            const result = await (tool as any).invoke(tc.args);
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: typeof result === 'string' ? result : JSON.stringify(result)
            }));
            
            // Transition back to NEW_ORDER
            nextPhase = ConversationPhase.NEW_ORDER;
            transitionCtx = `Customer decided to modify their cart. Current items: ${cart.length}. Return to ordering phase.`;
          } catch (error: any) {
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Error: ${error.message}`
            }));
          }
        }
      }
    }

    // If we're transitioning, return immediately
    if (nextPhase !== ConversationPhase.DELIVERY_SELECTION) {
      debugLog?.(`deliverySelectionNode: transitioning to ${nextPhase}`, { deliveryInfo, deliveryFee, transitionCtx });
      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        messages: allGeneratedMessages,
        deliveryInfo,
        deliveryFee,
        cart,
      };
    }

    // If rejected, re-invoke the LLM so it asks for the missing info
    if (rejected) {
      debugLog?.(`deliverySelectionNode: re-invoking LLM after rejected tool call (loop ${loopCount})`);
      try {
        response = await boundLlm.invoke([new SystemMessage(prompt), ...recentMessages, ...allGeneratedMessages]);
        allGeneratedMessages.push(response);
      } catch (error: any) {
        debugLog?.(`deliverySelectionNode: LLM re-invocation failed`, { error: error.message });
        throw error;
      }
    } else {
      // Tool call was present but not set_delivery_info — break
      break;
    }
  }

  // Extract responseText from the final LLM response
  {
    let responseText = typeof response.content === 'string' ? response.content : 'Please specify your delivery location.';
    responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

    if (!responseText) {
      responseText = 'Which wilaya are you located in?';
    }

    return {
      currentPhase: nextPhase,
      transitionContext: transitionCtx,
      responseText,
      messages: allGeneratedMessages,
      deliveryInfo,
      deliveryFee,
      cart,
    };
  }
}
