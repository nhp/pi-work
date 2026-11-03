# personal/auto template

Portable template for enabling a mixed-provider private router model (`personal/auto`) in a project.

## What this template contains

- `.pi/settings.json`:
  - `defaultProvider: "personal"`
  - `defaultModel: "auto"`
  - `enabledModels` scoped to `personal/auto`, `openai-codex/*`, and `zai-coding-cn/*`
- `extensions/personal-auto.ts`:
  - Virtual model router registered as `personal/auto`
  - Routes across OpenAI Codex + Z.ai models based on selected thinking level

## Install into a project

Copy the files into the target repository root:

```bash
cp -R templates/personal-auto/. /path/to/target-repo/
```

Then start Pi in that project and verify:

```bash
cd /path/to/target-repo
pi --list-models personal/auto
```

## Provider auth requirements

`personal/auto` only routes to providers with configured auth. Sign in first if needed:

```bash
pi auth status
pi auth login openai-codex
pi auth login zai-coding-cn
```

(Exact auth command names can vary by Pi version; use `pi auth --help` if needed.)
