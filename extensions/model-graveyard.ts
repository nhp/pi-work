/**
 * model-graveyard - remembers models the provider account rejects, across sessions.
 *
 * Pi only auto-retries *transient* failures (settings.md: retry.enabled). A removed model
 * fails permanently at send time, e.g. github-copilot answers 400 with
 * {"code":"model_not_supported","message":"The requested model is not supported."} - which
 * neither names the model nor reaches a virtual model's retry route. Without a memory, every
 * session that pins or prefers such a model fails the same way.
 *
 * This extension watches message_end for failed assistant messages whose error says the model
 * is gone, records provider/model in ~/.pi/agent/model-graveyard.json, and names the model in
 * a notification. The auto routers (router-auto, personal-auto, subagent-auto) read the
 * graveyard at route time and skip listed models. Entries expire 7 days after lastSeen, so a
 * re-enabled model gets one retry per week instead of being banned forever.
 *
 * The file is also written by runner processes (subagents load ambient extensions), which is
 * how a model that died inside a subagent teaches the parent setup.
 *
 * Delete ~/.pi/agent/model-graveyard.json to reset all entries.
 */

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export const GRAVEYARD_FILE = join(homedir(), ".pi", "agent", "model-graveyard.json");
export const GRAVEYARD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface GraveyardEntry {
	firstSeen: string;
	lastSeen: string;
	error: string;
	count: number;
}

/**
 * Phrases that mean the model itself is gone (removed from the account or provider catalog),
 * as opposed to transient failures (timeouts, rate limits) or context overflow. Kept narrow on
 * purpose: "invalid" and "unknown" alone also match context-overflow and unrelated 400s.
 */
const GONE_PHRASES =
	/not (?:found|available|supported|enabled)|does not exist|no longer available|unsupported|deprecated|disabled|model_not_found|model_not_supported|\b404\b|\b410\b/i;

export function isModelGone(errorMessage: string | undefined): boolean {
	return !!errorMessage && /model/i.test(errorMessage) && GONE_PHRASES.test(errorMessage);
}

export function readGraveyard(now = Date.now()): Map<string, GraveyardEntry> {
	try {
		const raw = JSON.parse(readFileSync(GRAVEYARD_FILE, "utf8")) as Record<string, GraveyardEntry>;
		const entries = new Map<string, GraveyardEntry>();
		for (const [key, entry] of Object.entries(raw)) {
			if (!entry || typeof entry.lastSeen !== "string") continue;
			if (now - Date.parse(entry.lastSeen) > GRAVEYARD_TTL_MS) continue; // expired: allow one retry
			entries.set(key, entry);
		}
		return entries;
	} catch {
		return new Map();
	}
}

/** Models currently denied, as "provider/id" keys, with mtime-cached reads. */
let deniedCache: { mtimeMs: number; keys: Set<string> } | undefined;

export function deniedModels(): Set<string> {
	try {
		const mtimeMs = statSync(GRAVEYARD_FILE).mtimeMs;
		if (deniedCache && deniedCache.mtimeMs === mtimeMs) return deniedCache.keys;
		const keys = new Set(readGraveyard().keys());
		deniedCache = { mtimeMs, keys };
		return keys;
	} catch {
		return deniedCache?.keys ?? new Set();
	}
}

function recordDenied(key: string, error: string): void {
	try {
		const existing = readGraveyard(Number.POSITIVE_INFINITY); // keep expired entries for firstSeen/count
		const now = new Date().toISOString();
		const previous = existing.get(key);
		existing.set(key, {
			firstSeen: previous?.firstSeen ?? now,
			lastSeen: now,
			error: error.split("\n")[0].slice(0, 300),
			count: (previous?.count ?? 0) + 1,
		});
		mkdirSync(dirname(GRAVEYARD_FILE), { recursive: true });
		const tmp = `${GRAVEYARD_FILE}.tmp`;
		writeFileSync(tmp, JSON.stringify(Object.fromEntries(existing), null, 2) + "\n");
		renameSync(tmp, GRAVEYARD_FILE); // atomic on POSIX; concurrent writers may lose one entry, never corrupt
		deniedCache = undefined;
	} catch {
		// The graveyard must never break a session.
	}
}

export default function (pi: ExtensionAPI) {
	pi.on("message_end", (event, ctx) => {
		const message = event.message as {
			role?: string;
			stopReason?: string;
			provider?: string;
			model?: string;
			errorMessage?: string;
		};
		if (message.role !== "assistant" || message.stopReason !== "error") return;
		if (!isModelGone(message.errorMessage)) return;
		const provider = message.provider;
		const model = message.model;
		if (!provider || !model) return;
		const key = `${provider}/${model}`;
		const already = deniedModels().has(key);
		recordDenied(key, message.errorMessage ?? "model unavailable");
		if (ctx.hasUI) {
			ctx.ui.notify(
				`${key} rejected by the provider account: ${(message.errorMessage ?? "").split("\n")[0].slice(0, 200)}` +
					` — denied until ${new Date(Date.now() + GRAVEYARD_TTL_MS).toISOString().slice(0, 10)}` +
					" (auto routers skip it; delete ~/.pi/agent/model-graveyard.json to reset).",
				"warning",
			);
		}
		if (!already) {
			// First sighting in this process: make sure later routes in long-lived runners see it.
			deniedCache = undefined;
		}
	});
}

