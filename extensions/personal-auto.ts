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
 * Continuations stay on the physical model of the previous response (prompt-cache
 * validity). A retry first tries the remaining candidates of the failed model's tier, in
 * case that provider is down or rate-limited. Out-of-loop requests (compaction summaries
 * etc.) always go to the cheap tier.
 *
 * Usage: /model personal/auto  (or defaultProvider "personal" + defaultModel "auto")
 */

import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext, ModelRoute } from "@earendil-works/pi-coding-agent";

type Thinking = "low" | "medium" | "high";

interface Candidate {
	provider: string;
	id: string;
	thinking: Thinking;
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

/**
 * First candidate of the tier whose provider has configured credentials.
 * `excludeId` skips a model that just failed (retry path).
 */
function pickAvailable(
	ctx: ExtensionContext,
	tier: Thinking,
	excludeId?: string,
): { model: NonNullable<ReturnType<ExtensionContext["modelRegistry"]["find"]>>; thinkingLevel: Thinking } | undefined {
	for (const candidate of TIERS[tier]) {
		if (candidate.id === excludeId) continue;
		const model = ctx.modelRegistry.find(candidate.provider, candidate.id);
		if (!model) continue;
		// Local llama.cpp does not require account auth; availability is model-presence.
		if (candidate.provider !== "llama.cpp" && !ctx.modelRegistry.hasConfiguredAuth(model)) continue;
		return { model, thinkingLevel: candidate.thinking };
	}
	return undefined;
}

/** First credentialled candidate across tiers, cheapest first. */
function pickAnyAvailable(ctx: ExtensionContext) {
	for (const tier of ["low", "medium", "high"] as Thinking[]) {
		const picked = pickAvailable(ctx, tier);
		if (picked) return picked;
	}
	return undefined;
}

const LOG_FILE = join(homedir(), ".pi", "agent", "personal-router-log.jsonl");

function logDecision(payload: Record<string, unknown>) {
	try {
		appendFileSync(LOG_FILE, `${JSON.stringify({ ts: new Date().toISOString(), ...payload })}\n`);
	} catch {
		// Best effort only: routing must never fail because logging failed.
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerVirtualModel({
		provider: "personal",
		id: "auto",
		name: "Personal Auto",
		thinkingLevels: ["low", "medium", "high"],
		contextWindow: 128_000,
		maxTokens: 32_768,
		route(request, ctx): ModelRoute {
			const sticky = request.failed ?? request.previous;

			if (request.reason === "direct") {
				const chosen = pickAvailable(ctx, "low") ?? pickAnyAvailable(ctx) ?? fail();
				logDecision({ event: "route", reason: request.reason, selected: `${chosen.model.provider}/${chosen.model.id}`, thinking: chosen.thinkingLevel, requested: request.thinkingLevel });
				return chosen;
			}

			if (request.reason !== "user" && sticky) {
				if (request.reason === "retry" && request.failed) {
					const tier = tierOfModel(request.failed.model.id) ?? "medium";
					const next = pickAvailable(ctx, tier, request.failed.model.id);
					if (next) {
						logDecision({ event: "retry", reason: request.reason, failed: `${request.failed.model.provider}/${request.failed.model.id}`, selected: `${next.model.provider}/${next.model.id}`, thinking: next.thinkingLevel, requested: request.thinkingLevel });
						return next;
					}
				}
				const continuation = { model: sticky.model, thinkingLevel: sticky.thinkingLevel ?? "medium" };
				logDecision({ event: "continuation", reason: request.reason, selected: `${continuation.model.provider}/${continuation.model.id}`, thinking: continuation.thinkingLevel, requested: request.thinkingLevel });
				return continuation;
			}

			const tier = clampLevel(request.thinkingLevel);
			const chosen = pickAvailable(ctx, tier) ?? pickAnyAvailable(ctx) ?? fail();
			logDecision({ event: "route", reason: request.reason, selected: `${chosen.model.provider}/${chosen.model.id}`, thinking: chosen.thinkingLevel, requested: request.thinkingLevel, tier });
			return chosen;
		},
	});
}

function fail(): never {
	throw new Error(
		"personal/auto: no candidate model available. Sign in to openai-codex or zai-coding-cn first (pi auth).",
	);
}
