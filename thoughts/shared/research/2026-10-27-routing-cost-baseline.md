# Routing cost evaluation — all available data

Generated: 2026-10-27 10:57 UTC | sessions analyzed: 152 (router/auto active in 5)


## 1. Spend by channel

Only `github-copilot` is metered real spend; codex/zai are flat/private.


| channel | model | reqs | cost | label |
|---|---|---|---|---|
| github-copilot | kimi-k3 | 12574 | $1530.87 | metered (real spend) |
| openai-codex | gpt-6-astra | 5796 | $1328.11 | flat subscription |
| zai-coding-cn | glm-5.3 | 1169 | $121.58 | private API |
| openai-codex | gpt-5.5 | 605 | $34.18 | flat subscription |
| openai-codex | gpt-6-sol | 760 | $33.27 | flat subscription |
| github-copilot | claude-opus-5 | 7 | $17.20 | metered (real spend) |
| github-copilot | gpt-5.3-codex | 77 | $4.20 | metered (real spend) |
| github-copilot | claude-sonnet-5.5 | 14 | $3.99 | metered (real spend) |
| openai-codex | gpt-6.1-sol | 34 | $0.96 | flat subscription |
| github-copilot | mai-code-1.1-flash | 1 | $0.01 | metered (real spend) |
| github-copilot | kimi-k2.7-code | 1 | $0.00 | metered (real spend) |

**Metered total: $1556.27**


Top metered projects: e3n-solvis/ $990.58, e3n-e3n-devops-360-healthcheck/ $167.77, nhp-feuerstat-sonstige-dienste/ $74.55, huber-community-co2os/ $67.73, e3n-solvis-develop/ $62.55


## 2. Delegation economics (subagent counterfactual)

Each run re-priced at kimi-k3 rates on the same token counts.


| agent | runs | ok | actual | as kimi-k3 | saved | models seen |
|---|---|---|---|---|---|---|
| codebase-analyzer | 2 | 2 | $1.321 | $5.282 | 75% | github-copilot/gemini-3.8-flash |
| codebase-locator | 2 | 2 | $0.086 | $1.204 | 93% | github-copilot/mai-code-1.1-flash |
| reviewer | 1 | 1 | $0.083 | $1.192 | 93% | openai-codex/gpt-5.6-luna |
| codebase-pattern-finder | 1 | 1 | $0.295 | $1.180 | 75% | github-copilot/gemini-3.8-flash |
| thoughts-locator | 2 | 2 | $0.053 | $0.763 | 93% | github-copilot/mai-code-1.1-flash |
| researcher | 1 | 1 | $1.107 | $1.735 | 36% | github-copilot/gpt-5.3-codex |
| thoughts-analyzer | 1 | 1 | $0.176 | $0.706 | 75% | github-copilot/gemini-3.8-flash |

**Delegation total: $3.12 actual vs $12.06 on kimi-k3 -> 74% saved (cost per completed run: $0.3121)**


## 3. Router decisions (router-log.jsonl)

Events: classify=19, continuation=183, phase_flip=10

Classified tiers: C=1, S=18

Models dispatched: github-copilot/kimi-k3=134, github-copilot/gpt-5.3-codex=77, github-copilot/mai-code-1.1-flash=1


## 4. Policy replay: PIW-0001 heuristic simulated over session history

User turns re-classified offline (phase flip after first successful edit), priced at Copilot rates. Answers: what would router/auto have cost on work that actually ran?


| project | turns | actual | simulated routed | delta |
|---|---|---|---|---|
| e3n-solvis/ | 7983 | $990.58 | $861.22 | +13% |
| e3n-e3n-devops-360-healthcheck/ | 623 | $167.77 | $137.22 | +18% |
| nhp-feuerstat-sonstige-dienste/ | 450 | $74.55 | $53.30 | +29% |
| huber-community-co2os/ | 668 | $67.73 | $49.74 | +27% |
| e3n-solvis-develop/ | 375 | $62.55 | $52.70 | +16% |
| nhp-feuerstat/ | 220 | $50.47 | $46.49 | +8% |
| e3n-e3n-magento-2-magento2-security-patches/ | 238 | $29.03 | $25.19 | +13% |
| e3n-e3n-magento-2-magento2-dev/ | 208 | $19.30 | $16.43 | +15% |
| nhp-pi-work/ | 386 | $18.54 | $16.81 | +9% |
| /home-nhp-dotfiles/ | 286 | $11.48 | $10.08 | +12% |
| e3n-e3n-devops-infrastructure-ansible/ | 197 | $14.45 | $13.62 | +6% |
| nhp-feuerstat-main/ | 116 | $7.08 | $6.32 | +11% |
| huber-marketing/ | 101 | $5.00 | $4.40 | +12% |
| nhp-remote-working-setup/ | 135 | $7.54 | $7.12 | +6% |
| e3n-magento2-dev/ | 103 | $6.34 | $6.01 | +5% |
| e3n/ | 108 | $2.47 | $2.31 | +6% |
| nhp-groupalarm-slack-bridge/ | 83 | $2.97 | $2.85 | +4% |
| - | 110 | $6.61 | $6.50 | +2% |
| e3n-e3n-shared-deployer/ | 50 | $1.46 | $1.36 | +7% |
| e3n-videor/ | 83 | $4.43 | $4.41 | +0% |
| e3n-e3n-devops-360-healthcheck-E3NDO-425-fundament/ | 19 | $1.20 | $1.19 | +1% |
| /home-nhp-orca-shannon/ | 59 | $1.55 | $1.55 | +0% |
| e3n-videor-magento/ | 21 | $1.03 | $1.03 | +0% |
| e3n-authority-flywheel/ | 25 | $1.17 | $1.17 | +0% |

**Replay total: $1555.27 actual vs $1329.02 simulated -> +15% (negative delta = routing would have cost MORE; weak models can inflate turns — see Triage/akaiserauer caveats)**


## Caveats

- Simulated routing assumes same token counts per model; real cheaper models may use more turns (cost per completed task is the metric that matters).
- Session 'completion' is not labeled; delegation success uses exitCode.
- openai-codex/zai shown at pi's list-price equivalents; real marginal cost differs (flat subscription / private API).
- Copilot rates are the usage-based table from GitHub docs; legacy premium-request multipliers may differ on annual plans.
