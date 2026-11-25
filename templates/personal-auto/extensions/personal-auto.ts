/**
 * personal/auto - a virtual model that routes across privately authenticated providers.
 *
 * Companion to router/auto (github-copilot): router/auto is the work router on the metered
 * Copilot channel; personal/auto is for non-work projects and prefers a local cheap model
 * first (llama.cpp), then falls back to the user's private accounts (openai-codex via
 * ChatGPT sign-in, zai-coding-cn).
 *
 * Registered under the synthetic provider "personal", so it is always listed as
 * `personal/auto`, regardless of which physical providers currently have credentials.
 * Candidates are gated at route time: local llama.cpp only needs model presence, while
 * remote providers require configured auth. Missing/unauthed candidates are skipped instead
 * of failing the turn.
 *
 * Tier mapping (the selected thinking level is the routing signal):
 * - low:    llama.cpp/qwen3-4b           -> glm-5.3-flash -> glm-4.6v -> gpt-5.6-luna
 * - medium: openai-codex/gpt-5.6-sol     -> gpt-5.6-terra -> glm-5.3   (routine work)
 * - high:   openai-codex/gpt-6.1-sol     -> gpt-6-sol -> glm-5.3       (hard problems)
 *
 * Mitigations:
 * - Startup refresh: model catalogs are refreshed on session start.
 * - Startup warning: first user turn warns when configured remote candidates are gone.
 * - Failure memory: a model whose error says it is gone is denylisted in router state for
 *   the rest of the session branch, so new turns do not keep retrying a dead first choice.
 *
 * Usage: /model personal/auto  (or defaultProvider "personal" + defaultModel "auto")
 */

import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext, ModelRoute } from "@earendil-works/pi-coding-agent";
import { deniedModels } from "./model-graveyard";

type Thinking = "low" | "medium" | "high";

interface Candidate {
	provider: string;
	id: string;
	thinking: Thinking;
}

interface RouterState {
	unavailable?: string[];
}

/** Physical candidates per tier, in fallback order. Cross-provider on purpose. */
const TIERS: Record<Thinking, Candidate[]> = {
	low: [
		{ provider: "llama.cpp", id: "qwen3-4b", thinking: "low" },
		{ provider: "zai-coding-cn", id: "glm-5.3-flash", thinking: "low" },
		{ provider: "zai-coding-cn", id: "glm-4.6v", thinking: "low" },
		{ provider: "openai-codex", id: "gpt-5.6-luna", thinking: "low" },
	],
	medium: [
		{ provider: "openai-codex", id: "gpt-5.6-sol", thinking: "medium" },
		{ provider: "zai-coding-cn", id: "glm-5.3", thinking: "medium" },
		{ provider: "openai-codex", id: "gpt-5.6-terra", thinking: "medium" },
	],
	high: [
		{ provider: "openai-codex", id: "gpt-6.1-sol", thinking: "high" },
		{ provider: "openai-codex", id: "gpt-6-sol", thinking: "high" },
		{ provider: "zai-coding-cn", id: "glm-5.3", thinking: "high" },
	],
};

const LOG_FILE = join(homedir(), ".pi", "agent", "personal-router-log.jsonl");
const GONE_PHRASES =
	/not (?:found|available|supported|enabled)|does not exist|no longer available|unsupported|deprecated|disabled|model_not_found|\b404\b|\b410\b/i;
const INVALID_TOOL_CALL =
	/unknown (?:agent|tool)|no such tool|invalid tool|unrecognized (?:agent|tool)|failed to parse tool|malformed tool|not a valid tool/i;

/** Map any offered thinking level onto the tier ladder. */
function clampLevel(level: string | undefined): Thinking {
	if (level === "low" || level === "minimal" || level === "off") return "low";
	if (level === "high" || level === "xhigh" || level === "max") return "high";
	return "medium";
}

/** Which tier currently serves a physical model id, if any. */
function tierOfModel(modelId: string): Thinking | undefined {
	for (const [tier, candidates] of Object.entries(TIERS) as [Thinking, Candidate[]][]) {
		if (candidates.some((c) => c.id === modelId)) return tier;
	}
	return undefined;
}

function modelKey(provider: string, id: string): string {
	return `${provider}/${id}`;
}

function isModelGone(errorMessage: string | undefined): boolean {
	return !!errorMessage && /model/i.test(errorMessage) && GONE_PHRASES.test(errorMessage);
}

function normalizeState(state?: RouterState): RouterState | undefined {
	if (!state?.unavailable?.length) return undefined;
	return { unavailable: [...new Set(state.unavailable)] };
}

/**
 * First candidate of the tier whose provider has configured credentials.
 * `exclude` skips a model that just failed transiently (retry path).
 */
function pickAvailable(
	ctx: ExtensionContext,
	tier: Thinking,
	unavailable: ReadonlySet<string>,
	exclude?: string,
): { model: NonNullable<ReturnType<ExtensionContext["modelRegistry"]["find"]>>; thinkingLevel: Thinking } | undefined {
	for (const candidate of TIERS[tier]) {
		const key = modelKey(candidate.provider, candidate.id);
		if (key === exclude || unavailable.has(key)) continue;
		const model = ctx.modelRegistry.find(candidate.provider, candidate.id);
		if (!model) continue;
		// Local llama.cpp does not require account auth; availability is model-presence.
		if (candidate.provider !== "llama.cpp" && !ctx.modelRegistry.hasConfiguredAuth(model)) continue;
		return { model, thinkingLevel: candidate.thinking };
	}
	return undefined;
}

/** First credentialled candidate across tiers, cheapest first. */
function pickAnyAvailable(ctx: ExtensionContext, unavailable: ReadonlySet<string>) {
	for (const tier of ["low", "medium", "high"] as Thinking[]) {
		const picked = pickAvailable(ctx, tier, unavailable);
		if (picked) return picked;
	}
	return undefined;
}

function missingConfiguredCandidates(ctx: ExtensionContext): string[] {
	const missing = new Set<string>();
	for (const tier of ["low", "medium", "high"] as Thinking[])
		for (const candidate of TIERS[tier]) {
			if (candidate.provider === "llama.cpp") continue; // optional local accelerator.
			if (!ctx.modelRegistry.find(candidate.provider, candidate.id)) missing.add(modelKey(candidate.provider, candidate.id));
		}
	return [...missing].sort();
}

function logDecision(payload: Record<string, unknown>) {
	try {
		appendFileSync(LOG_FILE, `${JSON.stringify({ ts: new Date().toISOString(), ...payload })}\n`);
	} catch {
		// Best effort only: routing must never fail because logging failed.
	}
}

function toolErrorTextsSinceLastUser(messages: readonly { role: string; isError?: boolean; content?: unknown }[]): string[] {
	const lastUser = messages.findLastIndex((message) => message.role === "user");
	const texts: string[] = [];
	for (const message of messages.slice(lastUser + 1)) {
		if (message.role !== "toolResult" || !message.isError) continue;
		const content = message.content;
		texts.push(
			typeof content === "string"
				? content
				: Array.isArray(content)
					? content.map((block) => (block && typeof block === "object" ? String((block as { text?: unknown }).text ?? "") : "")).join("\n")
					: "",
		);
	}
	return texts;
}

function invalidToolCallThisTurn(messages: readonly { role: string; isError?: boolean; content?: unknown }[]): boolean {
	return toolErrorTextsSinceLastUser(messages).some((text) => INVALID_TOOL_CALL.test(text));
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		const providers = [...new Set((["low", "medium", "high"] as Thinking[]).flatMap((tier) => TIERS[tier].map((candidate) => candidate.provider)))];
		try {
			await ctx.modelRegistry.refresh({ allowNetwork: true, providers });
			logDecision({ event: "catalog_refresh", providers });
		} catch (error) {
			logDecision({ event: "catalog_refresh_error", providers, error: error instanceof Error ? error.message : String(error) });
		}
	});

	pi.registerVirtualModel<RouterState>({
		provider: "personal",
		id: "auto",
		name: "Personal Auto",
		thinkingLevels: ["low", "medium", "high"],
		contextWindow: 128_000,
		maxTokens: 32_768,
		route(request, ctx): ModelRoute<RouterState> {
			const sticky = request.failed ?? request.previous;
			const state = normalizeState(request.state);
			const unavailable = new Set([...deniedModels(), ...(state?.unavailable ?? [])]);

			if (request.reason === "direct") {
				const chosen = pickAvailable(ctx, "low", unavailable) ?? pickAnyAvailable(ctx, unavailable) ?? fail();
				logDecision({ event: "route", reason: request.reason, selected: `${chosen.model.provider}/${chosen.model.id}`, thinking: chosen.thinkingLevel, requested: request.thinkingLevel, unavailable: [...unavailable] });
				return { ...chosen, state };
			}

			if (request.reason === "retry" && request.failed) {
				const failedTier = tierOfModel(request.failed.model.id) ?? "medium";
				const failedKey = modelKey(request.failed.model.provider, request.failed.model.id);
				const overflow = /context|overflow|too long|token/i.test(request.failed.message.errorMessage ?? "");

				if (isModelGone(request.failed.message.errorMessage)) {
					unavailable.add(failedKey);
					const nextState: RouterState = { unavailable: [...unavailable] };
					ctx.ui.notify(`personal/auto: ${failedKey} is unavailable (${request.failed.message.errorMessage ?? "provider rejected model"}). Routing to fallback.`, "warning");
					const next = pickAvailable(ctx, failedTier, unavailable) ?? pickAnyAvailable(ctx, unavailable) ?? fail();
					logDecision({ event: "retry_unavailable", reason: request.reason, failed: failedKey, selected: `${next.model.provider}/${next.model.id}`, thinking: next.thinkingLevel, requested: request.thinkingLevel, error: request.failed.message.errorMessage, unavailable: nextState.unavailable });
					return { ...next, state: nextState };
				}

				if (!overflow) {
					const next = pickAvailable(ctx, failedTier, unavailable, failedKey);
					if (next) {
						logDecision({ event: "retry_same_tier", reason: request.reason, failed: failedKey, selected: `${next.model.provider}/${next.model.id}`, thinking: next.thinkingLevel, requested: request.thinkingLevel, unavailable: [...unavailable] });
						return { ...next, state };
					}
				}
			}

			if (request.reason !== "user" && sticky) {
				// Semantic failure on cheap/local tier (e.g. invented tool/agent) => escalate.
				if (sticky.thinkingLevel === "low" && invalidToolCallThisTurn(request.messages as readonly { role: string; isError?: boolean; content?: unknown }[])) {
					const escalated = pickAvailable(ctx, "medium", unavailable) ?? pickAvailable(ctx, "high", unavailable) ?? pickAnyAvailable(ctx, unavailable) ?? fail();
					logDecision({ event: "semantic_escalation", reason: request.reason, from: `${sticky.model.provider}/${sticky.model.id}`, selected: `${escalated.model.provider}/${escalated.model.id}`, thinking: escalated.thinkingLevel, requested: request.thinkingLevel, unavailable: [...unavailable] });
					return { ...escalated, state };
				}
				const continuation = { model: sticky.model, thinkingLevel: sticky.thinkingLevel ?? "medium" };
				logDecision({ event: "continuation", reason: request.reason, selected: `${continuation.model.provider}/${continuation.model.id}`, thinking: continuation.thinkingLevel, requested: request.thinkingLevel, unavailable: [...unavailable] });
				return { ...continuation, state };
			}

			const missing = !state ? missingConfiguredCandidates(ctx) : [];
			if (missing.length) {
				ctx.ui.notify(`personal/auto: model catalog no longer lists ${missing.join(", ")}. Update tier candidates.`, "warning");
				logDecision({ event: "missing_candidates", missing });
			}

			const tier = clampLevel(request.thinkingLevel);
			const chosen = pickAvailable(ctx, tier, unavailable) ?? pickAnyAvailable(ctx, unavailable) ?? fail();
			logDecision({ event: "route", reason: request.reason, selected: `${chosen.model.provider}/${chosen.model.id}`, thinking: chosen.thinkingLevel, requested: request.thinkingLevel, tier, unavailable: [...unavailable] });
			return { ...chosen, state };
		},
	});
}

function fail(): never {
	throw new Error(
		"personal/auto: no candidate model available. Sign in to openai-codex or zai-coding-cn first (pi auth).",
	);
}
