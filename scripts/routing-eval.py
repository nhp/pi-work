#!/usr/bin/env python3
"""
routing-eval.py — offline evaluation harness for model routing (PIW-0003).

Answers: does tiered routing save money on COMPLETED WORK, not per token?

Data sources (all local, no provider calls):
  - ~/.pi/agent/sessions/*/*.jsonl                          main sessions (per-message provider/model/usage)
  - ~/.pi/agent/sessions/*/subagent-artifacts/*_meta.json   subagent runs (model, usage, exitCode)
  - ~/.pi/agent/router-log.jsonl                            router/auto decision log (PIW-0001)

Analyses:
  1. Channel summary     github-copilot = metered (real spend); openai-codex = flat subscription;
                         zai-coding-cn = private API. Only the metered channel is "real" cost.
  2. Delegation counterfactual: every subagent run re-priced at kimi-k3 rates -> exact savings
     from the agentOverrides tiering.
  3. Router report: tier distribution, phase flips, escalations, fallbacks from router-log.jsonl.
  4. Policy replay: re-run the PIW-0001 heuristic over session transcripts (user turns only,
     phase flip after first successful edit) and price the simulated routing at Copilot rates
     vs. what those sessions actually cost -> projected savings had router/auto been active.

Usage:
  routing-eval.py [--days N] [--write PATH]
"""

import argparse
import glob
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

SESSIONS_GLOB = os.path.expanduser("~/.pi/agent/sessions/*/*.jsonl")
SUBAGENT_GLOB = os.path.expanduser("~/.pi/agent/sessions/*/subagent-artifacts/*_meta.json")
ROUTER_LOG = os.path.expanduser("~/.pi/agent/router-log.jsonl")

# GitHub Copilot usage-based rates, USD per 1M tokens: (input, cacheRead, output).
COPILOT_RATES = {
    "kimi-k3": (3.00, 0.30, 15.00),
    "mai-code-1.1-flash": (0.20, 0.02, 1.20),
    "gemini-3.8-flash": (0.75, 0.075, 3.75),
    "gpt-5.3-codex": (1.75, 0.175, 14.00),
    "claude-sonnet-5.5": (2.00, 0.10, 10.00),
    "claude-haiku-4.5": (1.00, 0.10, 5.00),
    "gemini-4-argon": (2.00, 0.10, 10.00),
}
STRONG = "kimi-k3"
CHANNEL_LABEL = {
    "github-copilot": "metered (real spend)",
    "openai-codex": "flat subscription",
    "zai-coding-cn": "private API",
}

# PIW-0001 heuristic, mirrored from extensions/router-auto.ts (keep in sync).
C_HINTS = re.compile(
    r"^(was |was ist|what|where|wo |which|welche|how do i|wie |explain|erklär|zeig|show|list|liste|finde|find|wo liegt|is there|gibt es|was macht|what does)", re.I)
CHANGE_HINTS = re.compile(
    r"(implement|umsetz|bau|build|add feature|erstell|create|fix|bug|refactor|änder|change|update|migrat|rewrite|schreib|write|anpass|erweiter|lösch|delete|remove)", re.I)
S_HINTS = re.compile(
    r"(architekt|architecture|design|plan\b|planung|debug|fehlersuche|root cause|ursache|security|sicherheit|review|migration|skalier|performance|optimier|trade-?off|strategie|strategy|ticket|piw-\d|conzept|konzept)", re.I)

TIER_MODEL = {"C": "mai-code-1.1-flash", "M": "gpt-5.3-codex", "S": "kimi-k3"}


def classify(text: str) -> str:
    t = text.strip()
    if len(t) < 400 and C_HINTS.search(t) and not CHANGE_HINTS.search(t):
        return "C"
    if S_HINTS.search(t) or len(t) > 2500:
        return "S"
    return "M"


def bias(tier: str, thinking: str) -> str:
    if thinking in ("off", "minimal", "low") and tier == "S":
        return "M"
    if thinking in ("high", "xhigh", "max") and tier == "M":
        return "S"
    return tier


def price(model_id: str, inp: int, cr: int, out: int) -> float | None:
    rates = COPILOT_RATES.get(model_id)
    if not rates:
        return None
    return (inp * rates[0] + cr * rates[1] + out * rates[2]) / 1e6


def ts_of(entry) -> datetime | None:
    t = entry.get("timestamp")
    if not t:
        return None
    try:
        return datetime.fromisoformat(t.replace("Z", "+00:00"))
    except ValueError:
        return None


def user_text(message) -> str:
    content = message.get("content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=0, help="only include data from the last N days")
    ap.add_argument("--write", metavar="PATH", help="write markdown report to PATH")
    args = ap.parse_args()
    cutoff = datetime.now(timezone.utc) - timedelta(days=args.days) if args.days else None

    # --- Pass 1: main sessions -------------------------------------------------
    chan = defaultdict(lambda: {"reqs": 0, "cost": 0.0})
    model_stats = defaultdict(lambda: {"reqs": 0, "cost": 0.0})
    project_cost = defaultdict(float)
    replay = defaultdict(lambda: {"turns": 0, "actual": 0.0, "simulated": 0.0})
    sessions = 0
    auto_sessions = 0

    for fp in glob.glob(SESSIONS_GLOB):
        if "subagent-artifacts" in fp:
            continue
        project = fp.split("/")[-2].replace("--home-nhp-Projects-dev-", "").replace("--", "/")
        entries = []
        with open(fp) as fh:
            for line in fh:
                try:
                    entries.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
        if cutoff:
            entries_ts = [ts_of(e) for e in entries]
            if not any(t and t >= cutoff for t in entries_ts):
                continue
        sessions += 1

        thinking = "high"  # user default
        routed_auto = False
        cur_tier = None   # current simulated tier for the open user turn
        flipped = False   # phase flip already happened this turn

        for e in entries:
            ts = ts_of(e)
            if cutoff and ts and ts < cutoff:
                continue
            if e.get("type") == "model_change":
                routed_auto = e.get("modelId") == "auto"
            if e.get("type") == "thinking_level_change":
                thinking = e.get("thinkingLevel", thinking)
            msg = e.get("message") or {}
            role = msg.get("role")
            if role == "user":
                cur_tier = bias(classify(user_text(msg)), thinking)
                flipped = False
            if role == "toolResult" and cur_tier == "S" and not flipped:
                if msg.get("toolName") in ("edit", "write") and not msg.get("isError"):
                    cur_tier, flipped = "M", True  # plan->build phase flip
            if role != "assistant":
                continue
            u = msg.get("usage") or {}
            c = u.get("cost") or {}
            cost = c.get("total", 0.0) if isinstance(c, dict) else float(c or 0)
            provider, model = msg.get("provider", "?"), msg.get("model", "?")
            key = f"{provider}/{model}"
            chan[key]["reqs"] += 1
            chan[key]["cost"] += cost
            if provider == "github-copilot":
                model_stats[model]["reqs"] += 1
                model_stats[model]["cost"] += cost
                project_cost[project] += cost
            # Policy replay on copilot sessions only (the metered channel).
            if provider == "github-copilot" and cur_tier:
                sim = price(TIER_MODEL[cur_tier], u.get("input", 0), u.get("cacheRead", 0), u.get("output", 0))
                if sim is not None:
                    replay[project]["turns"] += 1
                    replay[project]["actual"] += cost
                    replay[project]["simulated"] += sim
        if routed_auto:
            auto_sessions += 1

    # --- Pass 2: subagent counterfactual ---------------------------------------
    sub = defaultdict(lambda: {"runs": 0, "ok": 0, "actual": 0.0, "as_k3": 0.0, "turns": 0})
    for fp in glob.glob(SUBAGENT_GLOB):
        if cutoff and datetime.fromtimestamp(os.path.getmtime(fp), timezone.utc) < cutoff:
            continue
        try:
            meta = json.load(open(fp))
        except (json.JSONDecodeError, OSError):
            continue
        agent = meta.get("agent", "?")
        model = (meta.get("model") or "?").split(":")[0]
        provider_model = model.split("/", 1)[-1]
        u = meta.get("usage") or {}
        s = sub[agent]
        s["runs"] += 1
        s["ok"] += 1 if meta.get("exitCode") == 0 else 0
        s["actual"] += u.get("cost", 0.0)
        s["turns"] += u.get("turns", 0)
        k3 = price(provider_model and STRONG, u.get("input", 0), u.get("cacheRead", 0), u.get("output", 0))
        s["as_k3"] += k3 if k3 is not None else u.get("cost", 0.0)
        s.setdefault("models", set()).add(model)

    # --- Pass 3: router decision log --------------------------------------------
    router = {"events": defaultdict(int), "tiers": defaultdict(int), "models": defaultdict(int)}
    if os.path.exists(ROUTER_LOG):
        with open(ROUTER_LOG) as fh:
            for line in fh:
                try:
                    e = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if cutoff:
                    try:
                        if datetime.fromisoformat(e["ts"].replace("Z", "+00:00")) < cutoff:
                            continue
                    except (KeyError, ValueError):
                        pass
                router["events"][e.get("event", "?")] += 1
                if e.get("event") == "classify":
                    router["tiers"][e.get("tier", "?")] += 1
                if e.get("model"):
                    router["models"][e["model"]] += 1

    # --- Report ------------------------------------------------------------------
    out = []
    w = out.append
    window = f"last {args.days} days" if args.days else "all available data"
    w(f"# Routing cost evaluation — {window}\n")
    w(f"Generated: {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC | sessions analyzed: {sessions} (router/auto active in {auto_sessions})\n")

    w("\n## 1. Spend by channel\n")
    w("Only `github-copilot` is metered real spend; codex/zai are flat/private.\n")
    w("\n| channel | model | reqs | cost | label |\n|---|---|---|---|---|")
    for key, v in sorted(chan.items(), key=lambda x: -x[1]["cost"]):
        provider = key.split("/")[0]
        w(f"| {provider} | {key.split('/', 1)[1]} | {v['reqs']} | ${v['cost']:.2f} | {CHANNEL_LABEL.get(provider, '?')} |")

    metered_total = sum(v["cost"] for k, v in chan.items() if k.startswith("github-copilot/"))
    w(f"\n**Metered total: ${metered_total:.2f}**\n")
    if project_cost:
        w("\nTop metered projects: " + ", ".join(f"{p} ${c:.2f}" for p, c in sorted(project_cost.items(), key=lambda x: -x[1])[:5]))

    w("\n\n## 2. Delegation economics (subagent counterfactual)\n")
    w("Each run re-priced at kimi-k3 rates on the same token counts.\n")
    w("\n| agent | runs | ok | actual | as kimi-k3 | saved | models seen |\n|---|---|---|---|---|---|---|")
    tot_a = tot_k = 0.0
    for agent, s in sorted(sub.items(), key=lambda x: -(x[1]["as_k3"] - x[1]["actual"])):
        saved = s["as_k3"] - s["actual"]
        tot_a += s["actual"]; tot_k += s["as_k3"]
        w(f"| {agent} | {s['runs']} | {s['ok']} | ${s['actual']:.3f} | ${s['as_k3']:.3f} | {100*saved/s['as_k3']:.0f}% | {', '.join(sorted(s.get('models', [])))} |")
    if tot_k:
        w(f"\n**Delegation total: ${tot_a:.2f} actual vs ${tot_k:.2f} on kimi-k3 -> {100*(tot_k-tot_a)/tot_k:.0f}% saved "
          f"(cost per completed run: ${tot_a/max(sum(s['ok'] for s in sub.values()),1):.4f})**\n")

    w("\n## 3. Router decisions (router-log.jsonl)\n")
    if router["events"]:
        w("Events: " + ", ".join(f"{k}={v}" for k, v in sorted(router["events"].items())))
        w("\nClassified tiers: " + (", ".join(f"{k}={v}" for k, v in sorted(router["tiers"].items())) or "none"))
        w("\nModels dispatched: " + ", ".join(f"{k}={v}" for k, v in sorted(router["models"].items(), key=lambda x: -x[1])))
    else:
        w("No router decisions logged yet.")

    w("\n\n## 4. Policy replay: PIW-0001 heuristic simulated over session history\n")
    w("User turns re-classified offline (phase flip after first successful edit), priced at Copilot rates. "
      "Answers: what would router/auto have cost on work that actually ran?\n")
    w("\n| project | turns | actual | simulated routed | delta |\n|---|---|---|---|---|")
    t_a = t_s = 0.0
    for p, r in sorted(replay.items(), key=lambda x: -(x[1]["actual"] - x[1]["simulated"])):
        if r["actual"] < 0.5:
            continue
        t_a += r["actual"]; t_s += r["simulated"]
        d = 100 * (r["actual"] - r["simulated"]) / r["actual"]
        w(f"| {p} | {r['turns']} | ${r['actual']:.2f} | ${r['simulated']:.2f} | {d:+.0f}% |")
    if t_a:
        w(f"\n**Replay total: ${t_a:.2f} actual vs ${t_s:.2f} simulated -> {100*(t_a-t_s)/t_a:+.0f}% "
          f"(negative delta = routing would have cost MORE; weak models can inflate turns — see Triage/akaiserauer caveats)**\n")

    w("\n## Caveats\n")
    w("- Simulated routing assumes same token counts per model; real cheaper models may use more turns (cost per completed task is the metric that matters).")
    w("- Session 'completion' is not labeled; delegation success uses exitCode.")
    w("- openai-codex/zai shown at pi's list-price equivalents; real marginal cost differs (flat subscription / private API).")
    w("- Copilot rates are the usage-based table from GitHub docs; legacy premium-request multipliers may differ on annual plans.")

    report = "\n".join(out)
    if args.write:
        os.makedirs(os.path.dirname(args.write), exist_ok=True)
        with open(args.write, "w") as fh:
            fh.write(report + "\n")
        print(f"report written to {args.write}")
    else:
        print(report)


if __name__ == "__main__":
    sys.exit(main())
