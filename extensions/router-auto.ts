/**
 * router/auto - a virtual model that routes each turn to a cost-appropriate model tier.
 *
 * Implements PIW-0001 (thoughts/shared/tickets/PIW-0001-heuristic-router-auto-virtual-model.md).
 *
 * Tier ladder (work scope, copilot-backed with optional local cheap tier):
 *
 * - C (cheap):    llama.cpp:qwen3-4b -> mai-code-2-flash / claude-haiku-5.5 / gemini-3.8-flash, thinking low
 *                 - trivial Q&A, lookups, quota-relief first
 * - M (mid):      gpt-6.1-terra / gpt-5.3-codex / mai-code-2, thinking medium  - routine work, implementation
 * - S (strong):   claude-fable-5.2 / claude-sonnet-5.5 / gpt-6.2-sol / kimi-k3, thinking high
 *                 - planning, debugging, architecture
 *
 * Tier picks follow benchmark + hands-on research (2026-11): gemini-4-argon was removed after
 * repeated hallucination reports; claude-fable-5.2 leads S as the strongest coding model
 * (price cap raised accordingly); mai-code-2* replaces the account-dead mai-code-1.1-flash.
 *
 * Behavior:
 * - New user turns are classified by a deterministic heuristic into C/M/S (PIW-0002 replaces this
 *   with an LLM classifier).
 * - Phase split (jev-router pattern): the S tier plans and makes the first edit; after the first
 *   successful edit/write tool call the session flips to "implementation" on the M tier and stays
 *   there - one deliberate prompt-cache miss per session.
 * - Continuations are sticky to the current phase model (prompt-cache validity).
 * - Retries escalate one tier up; context-overflow errors force the S tier.
 * - A failing tool result with test-failure patterns during implementation escalates to S
 *   (Triage paper: verification gate failure -> heavier tier; "err above the diagonal").
 * - An error tool result matching hallucinated tool/agent names (local small models invent
 *   calls, e.g. "Unknown agent: ...") escalates the C tier to M: semantic failure, not
 *   transport failure (PIW-0007 follow-up). Only C is affected; M/S stay sticky.
 * - Thinking level acts as user bias: low/off shifts S classifications down to M; high/xhigh
 *   upgrades M classifications to S. C classifications stay C regardless (trivia stays cheap).
 * - Tier models are resolved through ctx.modelRegistry at route time. Candidates may be
 *   provider-qualified (`provider:model-id`) or scope-local (`model-id`). A missing model
 *   falls back UP the ladder (C->M->S) and is logged; routing never fails a turn over a missing
 *   tier model.
 * - Context-window guard: down-routing is skipped when the conversation exceeds ~60% of the
 *   target model's context window (would force compaction and wipe the prompt cache).
 * - Models pricier than claude-fable-5.2 (by registry cost metadata) are never routed to automatically.
 * - Failure memory: a model whose error says it is gone (not found/supported/available, 404/410)
 *   is denylisted in the router state for the rest of the session branch and skipped at route
 *   time - otherwise every new turn would re-select the same dead first choice.
 * - Startup guard: provider catalogs refresh on session start, and on the first user turn of a
 *   session any configured candidate the catalog no longer lists is surfaced in a warning, so
 *   the tier lists get updated instead of silently falling back forever.
 *
 * Every routing decision is appended to ~/.pi/agent/router-log.jsonl (training corpus for
 * PIW-0003/PIW-0004).
 *
 * Usage: /model github-copilot/auto   (or: pi --model github-copilot/auto)
 */

import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext, ModelRoute, ModelRouteRequest } from "@earendil-works/pi-coding-agent";
import { deniedModels } from "./model-graveyard";

type Tier = "C" | "M" | "S";
type Thinking = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

interface TierSpec {
	/** Model candidates in fallback order within the tier.
	 *
	 * Forms:
	 * - "model-id"          -> resolved in the scope provider
	 * - "provider:model-id" -> resolved in the explicit provider
	 */
	models: string[];
	thinking: Thinking;
}

interface ScopeSpec {
	name: string;
	/** Absolute path prefixes; first match wins. */
	pathPrefixes: string[];
	provider: string;
	tiers: Record<Tier, TierSpec>;
}

/**
 * Project scopes. v0 keeps both scopes on github-copilot (Copilot-only initiative);
 * the private scope exists so other providers can be mapped in later without code changes.
 */
const SCOPES: ScopeSpec[] = [
	{
		name: "work",
		pathPrefixes: ["/home/nhp/Projects/"],
		provider: "github-copilot",
		tiers: {
			C: { models: ["llama.cpp:qwen3-4b", "mai-code-2-flash", "claude-haiku-5.5", "gemini-3.8-flash"], thinking: "low" },
			M: { models: ["gpt-6.1-terra", "gpt-5.3-codex", "mai-code-2"], thinking: "medium" },
			S: { models: ["claude-fable-5.2", "claude-sonnet-5.5", "gpt-6.2-sol", "kimi-k3"], thinking: "high" },
		},
	},
	{
		name: "private",
		pathPrefixes: [],
		provider: "github-copilot",
		tiers: {
			C: { models: ["llama.cpp:qwen3-4b", "mai-code-2-flash", "claude-haiku-5.5", "gemini-3.8-flash"], thinking: "low" },
			M: { models: ["gpt-6.1-terra", "gpt-5.3-codex", "mai-code-2"], thinking: "medium" },
			S: { models: ["claude-fable-5.2", "claude-sonnet-5.5", "gpt-6.2-sol", "kimi-k3"], thinking: "high" },
		},
	},
];

const DEFAULT_SCOPE = SCOPES[0];
const TIER_ORDER: Tier[] = ["C", "M", "S"];
const CONTEXT_GUARD_FRACTION = 0.6;
const LOG_FILE = join(homedir(), ".pi", "agent", "router-log.jsonl");

/** Tools whose successful result means implementation has started. */
const EDIT_TOOLS = new Set(["edit", "write"]);
/** Patterns in failed tool output that indicate a failing verification gate. */
const TEST_FAILURE = /(?:^|\n)\s*(?:fail(?:ed|ing)?|error|✗|✘)\b.*(?:test|spec|assert)|(?:test|spec)s?\s+(?:fail(?:ed|ing)?|error)/i;
/** Patterns in failed tool results that indicate a hallucinated/invalid tool or agent call
 *  (small local models invent names; observed live: "Unknown agent: pi-subagents"). */
const INVALID_TOOL_CALL =
	/unknown (?:agent|tool)|no such tool|invalid tool|unrecognized (?:agent|tool)|failed to parse tool|malformed tool|not a valid tool/i;

interface RouterState {
	phase: "planning" | "implementation";
	/** Physical model ID currently serving this session. */
	model: string;
	tier: Tier;
	/** "provider/id" of models that failed as unavailable; skipped for the rest of the branch. */
	unavailable?: string[];
}

type RouterRequest = ModelRouteRequest<RouterState>;

function log(entry: Record<string, unknown>): void {
	try {
		appendFileSync(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
	} catch {
		// Logging must never break routing.
	}
}

/** "provider/id" key used to remember a dead model for the rest of the session branch. */
function modelKey(provider: string, id: string): string {
	return `${provider}/${id}`;
}

/**
 * Phrases that mean the model itself is gone (removed from the account or provider catalog),
 * as opposed to transient failures (timeouts, rate limits) or context overflow. Kept narrow on
 * purpose: "invalid" and "unknown" alone also match context-overflow and unrelated 400s.
 */
const GONE_PHRASES =
	/not (?:found|available|supported|enabled)|does not exist|no longer available|unsupported|deprecated|disabled|model_not_found|\b404\b|\b410\b/i;

function isModelGone(errorMessage: string | undefined): boolean {
	return !!errorMessage && /model/i.test(errorMessage) && GONE_PHRASES.test(errorMessage);
}

function resolveScope(cwd: string): ScopeSpec {
	return SCOPES.find((scope) => scope.pathPrefixes.some((prefix) => cwd.startsWith(prefix))) ?? DEFAULT_SCOPE;
}

/** Estimated conversation size in tokens (cheap chars/4 heuristic). */
function estimateTokens(messages: readonly Message[]): number {
	let chars = 0;
	for (const message of messages) {
		const content = (message as { content?: unknown }).content;
		if (typeof content === "string") chars += content.length;
		else if (Array.isArray(content))
			for (const block of content)
				if (block && typeof block === "object" && typeof (block as { text?: unknown }).text === "string")
					chars += (block as { text: string }).text.length;
	}
	return Math.ceil(chars / 4);
}

function lastUserText(messages: readonly Message[]): string {
	const content = messages.filter((message) => message.role === "user").at(-1)?.content ?? "";
	if (typeof content === "string") return content;
	return content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
}

/** Whether a tool call since the last user message edited a file successfully. */
function editedThisTurn(messages: readonly Message[]): boolean {
	const lastUser = messages.findLastIndex((message) => message.role === "user");
	return messages
		.slice(lastUser + 1)
		.some((message) => message.role === "toolResult" && EDIT_TOOLS.has(message.toolName) && !message.isError);
}

/** Error texts of failed tool results since the last user message. */
function toolErrorTextsSinceLastUser(messages: readonly Message[]): string[] {
	const lastUser = messages.findLastIndex((message) => message.role === "user");
	const texts: string[] = [];
	for (const message of messages.slice(lastUser + 1)) {
		if (message.role !== "toolResult" || !message.isError) continue;
		const content = (message as { content?: unknown }).content;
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

/** Whether a tool result since the last user message looks like a failing verification gate. */
function testFailureThisTurn(messages: readonly Message[]): boolean {
	return toolErrorTextsSinceLastUser(messages).some((text) => TEST_FAILURE.test(text));
}

/** Whether a failed tool result since the last user message looks like a hallucinated tool call. */
function invalidToolCallThisTurn(messages: readonly Message[]): boolean {
	return toolErrorTextsSinceLastUser(messages).some((text) => INVALID_TOOL_CALL.test(text));
}

const C_HINTS =
	/^(was |was ist|what|where|wo |which|welche|how do i|wie |explain|erklär|zeig|show|list|liste|finde|find|wo liegt|is there|gibt es|was macht|what does)/i;
const CHANGE_HINTS =
	/(implement|umsetz|bau|build|add feature|erstell|create|fix|bug|refactor|änder|change|update|migrat|rewrite|schreib|write|anpass|erweiter|lösch|delete|remove)/i;
const S_HINTS =
	/(architekt|architecture|design|plan\b|planung|debug|fehlersuche|root cause|ursache|security|sicherheit|review|migration|skalier|performance|optimier|trade-?off|strategie|strategy|ticket|piw-\d|conzept|konzept)/i;

/** Deterministic tier classification for a new user turn (replaced by an LLM classifier in PIW-0002). */
function classify(text: string): Tier {
	const trimmed = text.trim();
	if (trimmed.length < 400 && C_HINTS.test(trimmed) && !CHANGE_HINTS.test(trimmed)) return "C";
	if (S_HINTS.test(trimmed) || trimmed.length > 2500) return "S";
	return "M";
}

/** Apply the user's thinking level as a bias on the classification. */
function biasByThinking(tier: Tier, level: Thinking): Tier {
	if ((level === "off" || level === "minimal" || level === "low") && tier === "S") return "M";
	if ((level === "high" || level === "xhigh" || level === "max") && tier === "M") return "S";
	return tier; // C stays C regardless: trivial turns stay cheap.
}

function dispatchedThinking(tier: Tier, userLevel: Thinking): Thinking {
	if (tier === "C") return "low";
	if (tier === "M") return "medium";
	return userLevel === "off" || userLevel === "minimal" || userLevel === "low" || userLevel === "medium" ? "high" : userLevel;
}

function parseCandidate(scopeProvider: string, candidate: string): { provider: string; id: string } {
	const separator = candidate.indexOf(":");
	if (separator <= 0) return { provider: scopeProvider, id: candidate };
	return { provider: candidate.slice(0, separator), id: candidate.slice(separator + 1) };
}

function tierOfModel(scope: ScopeSpec, modelId: string): Tier | undefined {
	for (const tier of TIER_ORDER) {
		if (scope.tiers[tier].models.some((candidate) => parseCandidate(scope.provider, candidate).id === modelId)) return tier;
	}
	return undefined;
}

/**
 * Resolve a tier to a physical model: walk the tier's fallback list, then the tiers above.
 * Skips models missing from the registry and models pricier than claude-fable-5.2 (registry cost metadata).
 */
function resolveModel(
	request: RouterRequest,
	ctx: ExtensionContext,
	scope: ScopeSpec,
	tier: Tier,
	unavailable: ReadonlySet<string>,
	exclude?: string,
): { model: ReturnType<ExtensionContext["modelRegistry"]["find"]> & object; tier: Tier; fellBackFrom?: string } {
	const referencePrice = ctx.modelRegistry.find(scope.provider, "claude-fable-5.2")?.cost?.input ?? Number.POSITIVE_INFINITY;
	for (let i = TIER_ORDER.indexOf(tier); i < TIER_ORDER.length; i++) {
		const current = TIER_ORDER[i];
		for (const candidate of scope.tiers[current].models) {
			const { provider, id } = parseCandidate(scope.provider, candidate);
			if (exclude === modelKey(provider, id) || unavailable.has(modelKey(provider, id))) continue;
			const model = ctx.modelRegistry.find(provider, id);
			if (!model) continue;
			if ((model.cost?.input ?? 0) > referencePrice) continue;
			return { model, tier: current, fellBackFrom: current === tier ? undefined : `${provider}:${id}` };
		}
	}
	throw new Error(`router/auto: no routable model found in scope '${scope.name}' (provider ${scope.provider})`);
}

/** Skip down-routing when the conversation would nearly fill the target model's context window. */
function fitsContext(model: { contextWindow?: number }, messages: readonly Message[]): boolean {
	if (!model.contextWindow) return true;
	return estimateTokens(messages) < CONTEXT_GUARD_FRACTION * model.contextWindow;
}

function route(
	request: RouterRequest,
	ctx: ExtensionContext,
	scope: ScopeSpec,
	tier: Tier,
	state: RouterState | undefined,
	event: string,
	exclude?: string,
): ModelRoute<RouterState> {
	const unavailable = new Set([...deniedModels(), ...(state?.unavailable ?? [])]);
	let resolved = resolveModel(request, ctx, scope, tier, unavailable, exclude);
	if (!fitsContext(resolved.model, request.messages) && resolved.tier !== "S") {
		log({ event: "context_guard", scope: scope.name, fromTier: resolved.tier, model: resolved.model.id, estTokens: estimateTokens(request.messages) });
		resolved = resolveModel(request, ctx, scope, "M", unavailable, exclude);
		if (!fitsContext(resolved.model, request.messages)) resolved = resolveModel(request, ctx, scope, "S", unavailable, exclude);
	}
	const thinking = dispatchedThinking(resolved.tier, request.thinkingLevel as Thinking);
	const nextState: RouterState = state ?? { phase: "planning", model: resolved.model.id, tier: resolved.tier };
	if (state) {
		nextState.model = resolved.model.id;
		nextState.tier = resolved.tier;
	}
	if (nextState.unavailable?.length === 0) delete nextState.unavailable;
	log({
		event,
		scope: scope.name,
		reason: request.reason,
		tier: resolved.tier,
		model: `${resolved.model.provider}/${resolved.model.id}`,
		thinking,
		userThinking: request.thinkingLevel,
		phase: nextState.phase,
		unavailable: nextState.unavailable,
		fellBack: resolved.fellBackFrom,
		textLen: lastUserText(request.messages).length,
		estTokens: estimateTokens(request.messages),
		cwd: process.cwd(),
	});
	return { model: resolved.model, thinkingLevel: thinking as ModelRoute["thinkingLevel"], state: nextState };
}

function missingConfiguredCandidates(scope: ScopeSpec, ctx: ExtensionContext): string[] {
	const missing = new Set<string>();
	for (const tier of TIER_ORDER)
		for (const candidate of scope.tiers[tier].models) {
			const { provider, id } = parseCandidate(scope.provider, candidate);
			if (provider !== scope.provider) continue; // e.g. optional local llama.cpp cheap tier.
			if (!ctx.modelRegistry.find(provider, id)) missing.add(modelKey(provider, id));
		}
	return [...missing].sort();
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		const scope = resolveScope(process.cwd());
		const providers = [...new Set(TIER_ORDER.flatMap((tier) => scope.tiers[tier].models.map((candidate) => parseCandidate(scope.provider, candidate).provider)))];
		try {
			await ctx.modelRegistry.refresh({ allowNetwork: true, providers });
			log({ event: "catalog_refresh", scope: scope.name, providers });
		} catch (error) {
			log({ event: "catalog_refresh_error", scope: scope.name, providers, error: error instanceof Error ? error.message : String(error) });
		}
	});

	pi.registerVirtualModel<RouterState>({
		provider: "github-copilot",
		id: "auto",
		name: "Auto (tier router)",
		thinkingLevels: ["low", "medium", "high", "xhigh"],
		// Conservative display values (smallest tier window) before the first response.
		contextWindow: 256_000,
		maxTokens: 128_000,
		async route(request, ctx) {
			const scope = resolveScope(process.cwd());

			// Compaction summaries and other out-of-loop requests go to the cheap tier.
			if (request.reason === "direct") return route(request, ctx, scope, "C", undefined, "direct");

			const state = request.state;

			// Retry after failure: keep tier first; context overflow forces S.
			if (request.reason === "retry" && request.failed) {
				const failedTier = tierOfModel(scope, request.failed.model.id) ?? "M";
				const failedKey = modelKey(request.failed.model.provider, request.failed.model.id);
				const overflow = /context|overflow|too long|token/i.test(request.failed.message.errorMessage ?? "");

				if (isModelGone(request.failed.message.errorMessage)) {
					const nextState: RouterState = state ?? {
						phase: "planning",
						model: request.failed.model.id,
						tier: failedTier,
						unavailable: [],
					};
					const unavailable = new Set(nextState.unavailable ?? []);
					unavailable.add(failedKey);
					nextState.unavailable = [...unavailable];
					ctx.ui.notify(`router/auto: ${failedKey} is unavailable (${request.failed.message.errorMessage ?? "provider rejected model"}). Routing to fallback.`, "warning");
					log({ event: "retry_mark_unavailable", scope: scope.name, failed: failedKey, error: request.failed.message.errorMessage });
					return route(request, ctx, scope, failedTier, nextState, "retry_unavailable");
				}

				if (overflow) return route(request, ctx, scope, "S", state, "retry_overflow", failedKey);
				return route(request, ctx, scope, failedTier, state, "retry_same_tier", failedKey);
			}

			if (request.reason !== "user" && state) {
				// Cheap tier (typically the local model) produced an invalid tool call:
				// semantic failure -> leave the local tier for this session branch (PIW-0007).
				if (state.tier === "C" && invalidToolCallThisTurn(request.messages)) {
					return route(request, ctx, scope, "M", state, "semantic_escalation");
				}
				// Planning made its first edit: flip the session to implementation on M.
				if (state.phase === "planning" && editedThisTurn(request.messages)) {
					return route(request, ctx, scope, "M", { ...state, phase: "implementation" }, "phase_flip");
				}
				// Verification gate failed during implementation: escalate to S (Triage guardrail).
				if (state.phase === "implementation" && state.tier !== "S" && testFailureThisTurn(request.messages)) {
					return route(request, ctx, scope, "S", state, "test_escalation");
				}
				// Sticky continuation: stay on the phase model.
				const stickyTier = state.tier;
				return route(request, ctx, scope, stickyTier, state, "continuation");
			}

			// New user turn: classify, apply thinking-level bias, route.
			const missing = !state ? missingConfiguredCandidates(scope, ctx) : [];
			if (missing.length) {
				ctx.ui.notify(`router/auto: model catalog no longer lists ${missing.join(", ")}. Update scope tiers.`, "warning");
				log({ event: "missing_candidates", scope: scope.name, missing });
			}
			const text = lastUserText(request.messages);
			const classified = biasByThinking(classify(text), request.thinkingLevel as Thinking);
			const planningState = state?.unavailable?.length
				? { phase: "planning" as const, model: state.model, tier: state.tier, unavailable: [...state.unavailable] }
				: undefined;
			return route(request, ctx, scope, classified, planningState, "classify");
		},
	});
}
