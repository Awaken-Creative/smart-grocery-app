import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaStopReason, BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";

/**
 * The assistant talks to a model through this interface so the provider can be
 * swapped without touching the chat route. Only Anthropic is implemented.
 */
export interface AIProvider {
  readonly name: string;
  respond(req: { system: string; messages: BetaMessageParam[]; tools: BetaTool[] }): Promise<{ content: BetaContentBlock[]; stopReason: BetaStopReason | null; model: string }>;
}

export type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam };

export const ASSISTANT_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export function isAssistantConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

class AnthropicProvider implements AIProvider {
  readonly name = "anthropic";
  private client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  async respond({ system, messages, tools }: { system: string; messages: BetaMessageParam[]; tools: BetaTool[] }) {
    const msg = await this.client.beta.messages
      .stream({
        model: ASSISTANT_MODEL,
        max_tokens: 16000,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        // If a safety classifier declines, the API retries on a suitable model
        // instead of returning an empty answer.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        tools,
        messages,
      })
      .finalMessage();
    return { content: msg.content, stopReason: msg.stop_reason, model: msg.model };
  }
}

export function getProvider(): AIProvider {
  return new AnthropicProvider();
}
