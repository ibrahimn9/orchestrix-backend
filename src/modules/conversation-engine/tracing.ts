export interface TracingConfig {
  enabled: boolean;
  project: string;
}

export interface TraceCallConfig {
  runName: string;
  tags: string[];
  metadata: Record<string, string>;
}

/**
 * Initialize LangSmith tracing by setting the LANGCHAIN_* env vars.
 */
export function initTracing(): TracingConfig {
  const enabled = process.env.LANGSMITH_TRACING === 'true';
  const project = process.env.LANGSMITH_PROJECT || 'orchestrix-ai-dev';

  if (enabled) {
    if (!process.env.LANGSMITH_API_KEY) {
      console.warn('[tracing] LANGSMITH_TRACING is enabled but LANGSMITH_API_KEY is not set.');
    }

    process.env.LANGCHAIN_TRACING_V2 = 'true';
    process.env.LANGCHAIN_API_KEY = process.env.LANGSMITH_API_KEY;
    process.env.LANGCHAIN_PROJECT = project;
    process.env.LANGCHAIN_CALLBACKS_BACKGROUND = 'true';

    console.log(`[tracing] LangSmith enabled → project: ${project}`);
  } else {
    process.env.LANGCHAIN_TRACING_V2 = 'false';
  }

  return { enabled, project };
}

/**
 * Build the trace config object for graph.invoke().
 */
export function buildTraceConfig(opts: {
  sessionId: string;
  storeId: string;
  phase: string;
  extraTags?: string[];
}): TraceCallConfig {
  return {
    runName: 'Orchestrix Conversation',
    tags: ['orchestrix', ...(opts.extraTags ?? [])],
    metadata: {
      session_id: opts.sessionId,
      store_id: opts.storeId,
      phase: opts.phase,
    },
  };
}
