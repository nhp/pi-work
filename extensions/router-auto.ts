/**
 * router/auto - a virtual model that routes each turn to a cost-appropriate model tier.
 *
 * Implements PIW-0001 (thoughts/shared/tickets/PIW-0001-heuristic-router-auto-virtual-model.md).
 *
 * Tier ladder (work scope, copilot-backed with optional local cheap tier):
 *
 * - C (cheap):    llama.cpp:qwen3-4b -> mai-code-1.1-flash / gemini-3.8-flash, thinking low
 *                 - trivial Q&A, lookups, quota-relief first
 * - M (mid):      gpt-5.3-codex / gemini-4-argon,        thinking medium  - routine work, implementation
 * - S (strong):   kimi-k3 / claude-sonnet-5.5,           thinking high    - planning, debugging, architecture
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
 * - Thinking level acts as user bias: low/off shifts S classifications down to M; high/xhigh
 *   upgrades M classifications to S. C classifications stay C regardless (trivia stays cheap).
 * - Tier models are resolved through ctx.modelRegistry at route time. Candidates may be
 *   provider-qualified (`provider:model-id`) or scope-local (`model-id`). A missing model
 *   falls back UP the ladder (C->M->S) and is logged; routing never fails a turn over a missing
 *   tier model.
 * - Context-window guard: down-routing is skipped when the conversation exceeds ~60% of the
 *   target model's context window (would force compaction and wipe the prompt cache).
 * - Models pricier than kimi-k3 (by registry cost metadata) are never routed to automatically.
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
			C: { models: ["llama.cpp:qwen3-4b", "mai-code-1.1-flash", "gemini-3.8-flash"], thinking: "low" },
			M: { models: ["gpt-5.3-codex", "gemini-4-argon"], thinking: "medium" },
			S: { models: ["kimi-k3", "claude-sonnet-5.5"], thinking: "high" },
		},
	},
	{
		name: "private",
		pathPrefixes: [],
		provider: "github-copilot",
		tiers: {
			C: { models: ["llama.cpp:qwen3-4b", "mai-code-1.1-flash", "gemini-3.8-flash"], thinking: "low" },
			M: { models: ["gpt-5.3-codex", "gemini-4-argon"], thinking: "medium" },
			S: { models: ["kimi-k3", "claude-sonnet-5.5"], thinking: "high" },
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

interface RouterState {
	phase: "planning" | "implementation";
	/** Physical model ID currently serving this session. */
	model: string;
	tier: Tier;
}

type RouterRequest = ModelRouteRequest<RouterState>;

function log(entry: Record<string, unknown>): void {
	try {
		appendFileSync(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
	} catch {
		// Logging must never break routing.
	}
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

/** Whether a tool result since the last user message looks like a failing verification gate. */
function testFailureThisTurn(messages: readonly Message[]): boolean {
	const lastUser = messages.findLastIndex((message) => message.role === "user");
	return messages.slice(lastUser + 1).some((message) => {
		if (message.role !== "toolResult" || !message.isError) return false;
		const content = (message as { content?: unknown }).content;
		const text =
			typeof content === "string"
				? content
				: Array.isArray(content)
					? content.map((block) => (block && typeof block === "object" ? String((block as { text?: unknown }).text ?? "") : "")).join("\n")
					: "";
		return TEST_FAILURE.test(text);
	});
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
 * Skips models missing from the registry and models pricier than kimi-k3 (registry cost metadata).
 */
function resolveModel(
	request: RouterRequest,
	ctx: ExtensionContext,
	scope: ScopeSpec,
	tier: Tier,
): { model: ReturnType<ExtensionContext["modelRegistry"]["find"]> & object; tier: Tier; fellBackFrom?: string } {
	const referencePrice = ctx.modelRegistry.find(scope.provider, "kimi-k3")?.cost?.input ?? Number.POSITIVE_INFINITY;
	for (let i = TIER_ORDER.indexOf(tier); i < TIER_ORDER.length; i++) {
		const current = TIER_ORDER[i];
		for (const candidate of scope.tiers[current].models) {
			const { provider, id } = parseCandidate(scope.provider, candidate);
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
): ModelRoute<RouterState> {
	let resolved = resolveModel(request, ctx, scope, tier);
	if (!fitsContext(resolved.model, request.messages) && resolved.tier !== "S") {
		log({ event: "context_guard", scope: scope.name, fromTier: resolved.tier, model: resolved.model.id, estTokens: estimateTokens(request.messages) });
		resolved = resolveModel(request, ctx, scope, "M");
		if (!fitsContext(resolved.model, request.messages)) resolved = resolveModel(request, ctx, scope, "S");
	}
	const thinking = dispatchedThinking(resolved.tier, request.thinkingLevel as Thinking);
	const nextState: RouterState = state ?? { phase: "planning", model: resolved.model.id, tier: resolved.tier };
	if (state) {
		nextState.model = resolved.model.id;
		nextState.tier = resolved.tier;
	}
	log({
		event,
		scope: scope.name,
		reason: request.reason,
		tier: resolved.tier,
		model: `${resolved.model.provider}/${resolved.model.id}`,
		thinking,
		userThinking: request.thinkingLevel,
		phase: nextState.phase,
		fellBack: resolved.fellBackFrom,
		textLen: lastUserText(request.messages).length,
		estTokens: estimateTokens(request.messages),
		cwd: process.cwd(),
	});
	return { model: resolved.model, thinkingLevel: thinking as ModelRoute["thinkingLevel"], state: nextState };
}

export default function (pi: ExtensionAPI) {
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

			// Retry after failure: escalate one tier; context overflow forces S.
			if (request.reason === "retry" && request.failed) {
				const failedTier = tierOfModel(scope, request.failed.model.id) ?? "M";
				const overflow = /context|overflow|too long|token/i.test(request.failed.message.errorMessage ?? "");
				const escalated: Tier = overflow ? "S" : (TIER_ORDER[Math.min(TIER_ORDER.indexOf(failedTier) + 1, TIER_ORDER.length - 1)] ?? "S");
				return route(request, ctx, scope, escalated, state, overflow ? "retry_overflow" : "retry_escalate");
			}

			if (request.reason !== "user" && state) {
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
			const text = lastUserText(request.messages);
			const classified = biasByThinking(classify(text), request.thinkingLevel as Thinking);
			return route(request, ctx, scope, classified, undefined, "classify");
		},
	});
}
