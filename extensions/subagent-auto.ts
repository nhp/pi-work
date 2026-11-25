/**
 * github-copilot/sub-fast, sub-mid, sub-strong - availability-chain virtual models for subagents.
 *
 * Subagent model settings pin one physical model per agent (subagents.defaultModel /
 * agentOverrides in settings.json). When the Copilot account stops serving that model, the
 * provider only fails the request at send time ("The requested model is not supported",
 * model_not_supported) and the pinned subagent fails hard - without naming the model.
 *
 * These virtual models replace the pins with static fallback chains (no turn classification;
 * subagent roles already encode the tier). Behavior:
 * - user/direct turns pick the first candidate present in the catalog and not denylisted.
 * - Continuations stay on the model of the previous response (prompt-cache validity).
 * - Retries skip the failed model and walk down the chain. A failure whose error says the
 *   model is gone (not found/supported/available, 404/410, model_not_supported) is denylisted
 *   in the router state for the rest of the session branch, so later turns skip it directly.
 * - The first user turn of a session branch warns when a configured candidate left the catalog.
 * - If every candidate fails, the thrown error names the chain and the denied models.
 *
 * Every fallback is appended to ~/.pi/agent/subagent-router-log.jsonl, including the physical
 * model that failed - the provider error itself does not say which model was rejected.
 *
 * Usage in settings.json: subagents.defaultModel "github-copilot/sub-mid",
 * agentOverrides model "github-copilot/sub-fast" | "sub-mid" | "sub-strong".
 */

import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext, ModelRoute } from "@earendil-works/pi-coding-agent";
import { deniedModels } from "./model-graveyard";

interface ChainState {
	/** Physical "provider/id" keys that failed as unavailable; skipped for the rest of the branch. */
	unavailable?: string[];
}

interface Chain {
	id: string;
	name: string;
	/** Physical github-copilot model ids in fallback order. */
	models: string[];
}

const PROVIDER = "github-copilot";

const CHAINS: Chain[] = [
	{
		id: "sub-fast",
		name: "Subagent Fast (fallback chain)",
		models: ["mai-code-2-flash", "claude-haiku-5.5", "gpt-6-luna", "gemini-3.8-flash"],
	},
	{
		id: "sub-mid",
		name: "Subagent Mid (fallback chain)",
		models: ["gpt-6.1-terra", "gpt-5.3-codex", "mai-code-2"],
	},
	{
		id: "sub-strong",
		name: "Subagent Strong (fallback chain)",
		models: ["claude-fable-5.2", "claude-sonnet-5.5", "gpt-6.2-sol"],
	},
];

const LOG_FILE = join(homedir(), ".pi", "agent", "subagent-router-log.jsonl");

/**
 * Phrases that mean the model itself is gone (removed from the account or provider catalog),
 * as opposed to transient failures (timeouts, rate limits) or context overflow. Kept narrow on
 * purpose: "invalid" and "unknown" alone also match context-overflow and unrelated 400s.
 */
const GONE_PHRASES =
	/not (?:found|available|supported|enabled)|does not exist|no longer available|unsupported|deprecated|disabled|model_not_found|model_not_supported|\b404\b|\b410\b/i;

function modelKey(provider: string, id: string): string {
	return `${provider}/${id}`;
}

function isModelGone(errorMessage: string | undefined): boolean {
	return !!errorMessage && /model/i.test(errorMessage) && GONE_PHRASES.test(errorMessage);
}

function log(entry: Record<string, unknown>): void {
	try {
		appendFileSync(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
	} catch {
		// Logging must never break routing.
	}
}

type FoundModel = NonNullable<ReturnType<ExtensionContext["modelRegistry"]["find"]>>;

/** First chain candidate in the catalog and not skipped. `exclude` skips a model that just failed. */
function pick(ctx: ExtensionContext, chain: Chain, unavailable: ReadonlySet<string>, exclude?: string): FoundModel | undefined {
	for (const id of chain.models) {
		const key = modelKey(PROVIDER, id);
		if (key === exclude || unavailable.has(key)) continue;
		const model = ctx.modelRegistry.find(PROVIDER, id);
		if (model) return model;
	}
	return undefined;
}

/** Configured candidates the provider catalog no longer lists. */
function missingCandidates(ctx: ExtensionContext, chain: Chain): string[] {
	return chain.models.filter((id) => !ctx.modelRegistry.find(PROVIDER, id)).map((id) => modelKey(PROVIDER, id));
}

function noCandidate(chain: Chain, unavailable: ReadonlySet<string>): never {
	const denied = [...unavailable];
	throw new Error(
		`${PROVIDER}/${chain.id}: no candidate available. ` +
			(denied.length ? `Denied this session after provider errors: ${denied.join(", ")}. ` : "") +
			`Chain: ${chain.models.map((id) => modelKey(PROVIDER, id)).join(" -> ")}. Check the github-copilot account's enabled models.`,
	);
}

export default function (pi: ExtensionAPI) {
	for (const chain of CHAINS) {
		pi.registerVirtualModel<ChainState>({
			provider: PROVIDER,
			id: chain.id,
			name: chain.name,
			thinkingLevels: ["low", "medium", "high"],
			// Conservative display values (smallest chain window) before the first response.
			contextWindow: 128_000,
			maxTokens: 32_768,
			route(request, ctx): ModelRoute<ChainState> {
				const state = request.state?.unavailable?.length ? { unavailable: [...new Set(request.state.unavailable)] } : undefined;
				const unavailable = new Set([...deniedModels(), ...(state?.unavailable ?? [])]);

				// Retry after failure: walk the chain past the failed model; remember dead models.
				if (request.reason === "retry" && request.failed) {
					const failedKey = modelKey(request.failed.model.provider, request.failed.model.id);
					if (isModelGone(request.failed.message.errorMessage)) {
						unavailable.add(failedKey);
						ctx.ui.notify(`${PROVIDER}/${chain.id}: ${failedKey} is unavailable (${request.failed.message.errorMessage ?? "provider rejected model"}). Routing to fallback.`, "warning");
						log({ event: "model_gone", chain: chain.id, failed: failedKey, error: request.failed.message.errorMessage?.slice(0, 300) });
					}
					const next = pick(ctx, chain, unavailable, failedKey);
					if (!next) noCandidate(chain, unavailable);
					const nextState: ChainState = { unavailable: [...unavailable] };
					log({ event: "retry_fallback", chain: chain.id, failed: failedKey, selected: modelKey(next.provider, next.id), unavailable: nextState.unavailable });
					return { model: next, thinkingLevel: request.thinkingLevel, state: nextState };
				}

				// Continuations stay on the model that served the turn (prompt-cache validity).
				if (request.reason !== "user" && request.previous) {
					return { model: request.previous.model, thinkingLevel: request.previous.thinkingLevel ?? request.thinkingLevel, state };
				}

				// First user turn of a session branch: warn about candidates the catalog lost.
				if (request.reason === "user" && !request.state) {
					const missing = missingCandidates(ctx, chain);
					if (missing.length) {
						ctx.ui.notify(`${PROVIDER}/${chain.id}: catalog no longer lists ${missing.join(", ")} - update the chain in subagent-auto.ts.`, "warning");
						log({ event: "missing_candidates", chain: chain.id, missing });
					}
				}

				const chosen = pick(ctx, chain, unavailable) ?? noCandidate(chain, unavailable);
				log({ event: "route", reason: request.reason, chain: chain.id, selected: modelKey(chosen.provider, chosen.id), unavailable: [...unavailable] });
				return { model: chosen, thinkingLevel: request.thinkingLevel, state };
			},
		});
	}
}
