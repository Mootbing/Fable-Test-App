import Anthropic from "@anthropic-ai/sdk";

/**
 * Shared Anthropic client singleton.
 *
 * The SDK reads ANTHROPIC_API_KEY from the environment, so no explicit
 * configuration is needed here. Import this instead of constructing new
 * clients so connection pooling and retry state are shared.
 */
export const anthropic = new Anthropic();
