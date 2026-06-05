import { AIMessage, BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { RunnableConfig } from '@langchain/core/runnables';

/**
 * Extract the content of the last HumanMessage from a messages array.
 */
export function getLastHumanMessage(messages: BaseMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] instanceof HumanMessage) {
      const content = messages[i].content;
      return typeof content === 'string' ? content : '';
    }
  }
  return '';
}

/**
 * Extract the tool call ID from a config if available.
 */
export function getToolCallId(config: any): string {
  // In LangChain tool calls, the tool_call_id is usually in the message or passed in config
  return config?.toolCall?.id ?? '';
}

export const FALLBACK_RESPONSE =
  "I'm sorry, I encountered an error. Could you please repeat that?";

/**
 * Find the last AIMessage in a messages array and return its text content.
 */
export function extractLastAiResponse(messages: BaseMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] instanceof AIMessage) {
      const content = messages[i].content;
      return typeof content === 'string' ? content : FALLBACK_RESPONSE;
    }
  }
  return FALLBACK_RESPONSE;
}

/**
 * Safely truncate a message array to the last N messages.
 * Ensures that if a ToolMessage is included, its preceding AIMessage (with tool_calls)
 * is also included.
 */
export function safeTruncateMessages(messages: BaseMessage[], limit: number): BaseMessage[] {
  if (messages.length <= limit) return messages;

  let truncated = messages.slice(-limit);

  // If the first message in the truncated list is a ToolMessage,
  // we must include the message before it until we find a non-ToolMessage
  // (which should be the AIMessage with tool_calls).
  while (truncated.length < messages.length && truncated[0] instanceof ToolMessage) {
    const prevIndex = messages.length - truncated.length - 1;
    if (prevIndex < 0) break;
    truncated.unshift(messages[prevIndex]);
  }

  // Double check: if we now start with an AIMessage but it's part of a tool call sequence,
  // we're good. But if we start with a ToolMessage, we have to keep going back.
  // Actually, the previous loop handles this.

  return truncated;
}
