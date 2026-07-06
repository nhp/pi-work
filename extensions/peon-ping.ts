import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { spawn } from "node:child_process";

/**
 * peon-ping for Pi — small CESP v1.0 player.
 *
 * Reads OpenPeon/CESP sound packs from ~/.openpeon/packs and maps Pi events to
 * sound categories. This is intentionally smaller than the OpenCode plugin but
 * keeps the useful feel: start/done/error/progress/input-required sounds,
 * desktop notifications, tab title updates, pause file, and basic relay support.
 */

type CESPCategory =
  | "session.start"
  | "session.end"
  | "task.acknowledge"
  | "task.complete"
  | "task.error"
  | "task.progress"
  | "input.required"
  | "resource.limit"
  | "user.spam";

type CESPSound = { file: string; label?: string; sha256?: string };
type CESPManifest = {
  cesp_version?: string;
  name?: string;
  display_name?: string;
  categories?: Partial<Record<CESPCategory, { sounds?: CESPSound[] }>>;
  category_aliases?: Record<string, CESPCategory>;
};

type PeonConfig = {
  default_pack: string;
  active_pack?: string;
  volume: number;
  enabled: boolean;
  desktop_notifications: boolean;
  categories: Partial<Record<CESPCategory, boolean>>;
  debounce_ms: number;
  session_start_cooldown_seconds: number;
  relay_host?: string;
  relay_port?: number;
};

type PeonState = {
  last_played?: Partial<Record<CESPCategory, string>>;
  last_session_start_sound_time?: number;
};

const PLUGIN_DIR = join(homedir(), ".config", "pi", "peon-ping");
const CONFIG_PATH = join(PLUGIN_DIR, "config.json");
const STATE_PATH = join(PLUGIN_DIR, ".state.json");
const PAUSED_PATH = join(PLUGIN_DIR, ".paused");
const DEFAULT_PACKS_DIR = join(homedir(), ".openpeon", "packs");

const DEFAULT_CONFIG: PeonConfig = {
  default_pack: "peon",
  volume: 0.5,
  enabled: true,
  desktop_notifications: true,
  debounce_ms: 500,
  session_start_cooldown_seconds: 30,
  categories: {
    "session.start": true,
    "session.end": true,
    "task.acknowledge": true,
    "task.complete": true,
    "task.error": true,
    "task.progress": true,
    "input.required": true,
    "resource.limit": true,
    "user.spam": true,
  },
};

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function loadConfig(): PeonConfig {
  const parsed = readJson<Partial<PeonConfig>>(CONFIG_PATH, {});
  return {
    ...DEFAULT_CONFIG,
    ...parsed,
    default_pack: parsed.default_pack ?? parsed.active_pack ?? DEFAULT_CONFIG.default_pack,
    categories: { ...DEFAULT_CONFIG.categories, ...(parsed.categories ?? {}) },
  };
}

function loadState(): PeonState {
  return readJson<PeonState>(STATE_PATH, { last_played: {} });
}

function saveState(state: PeonState) {
  try {
    mkdirSync(PLUGIN_DIR, { recursive: true });
    writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  } catch {}
}

function migrateLegacyManifest(raw: any): CESPManifest {
  const map: Record<string, CESPCategory> = {
    greeting: "session.start",
    thinking: "task.acknowledge",
    complete: "task.complete",
    error: "task.error",
    waiting: "input.required",
  };

  const categories: CESPManifest["categories"] = {};
  for (const [legacyName, category] of Object.entries(map)) {
    const entry = raw.categories?.[legacyName] ?? raw[legacyName];
    const sounds = Array.isArray(entry?.sounds) ? entry.sounds : Array.isArray(entry) ? entry : [];
    if (sounds.length > 0) categories![category] = { sounds };
  }

  return {
    cesp_version: "1.0",
    name: raw.name ?? "legacy",
    display_name: raw.display_name ?? raw.name ?? "Legacy Pack",
    categories,
  };
}

function loadManifest(packDir: string): CESPManifest | null {
  const modern = join(packDir, "openpeon.json");
  const legacy = join(packDir, "manifest.json");
  if (existsSync(modern)) return readJson<CESPManifest | null>(modern, null);
  if (existsSync(legacy)) return migrateLegacyManifest(readJson<any>(legacy, {}));
  return null;
}

function pickSound(manifest: CESPManifest, category: CESPCategory, state: PeonState): CESPSound | null {
  const sounds = manifest.categories?.[category]?.sounds ?? [];
  if (sounds.length === 0) return null;

  const last = state.last_played?.[category];
  const choices = sounds.length > 1 ? sounds.filter((s) => s.file !== last) : sounds;
  const picked = choices[Math.floor(Math.random() * choices.length)] ?? sounds[0];
  state.last_played = { ...(state.last_played ?? {}), [category]: picked.file };
  return picked;
}

function commandExists(cmd: string): boolean {
  const paths = (process.env.PATH ?? "").split(":");
  return paths.some((dir) => existsSync(join(dir, cmd)));
}

function spawnDetached(command: string, args: string[]) {
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.unref();
  } catch {}
}

function playSound(filePath: string, volume: number, config: PeonConfig) {
  if (!existsSync(filePath)) return;

  const relayHost = config.relay_host ?? process.env.PEON_RELAY_HOST;
  const relayPort = Number(config.relay_port ?? process.env.PEON_RELAY_PORT ?? 0);
  if ((process.env.SSH_CONNECTION || process.env.REMOTE_CONTAINERS || process.env.CODESPACES) && relayHost && relayPort) {
    const encoded = encodeURIComponent(relative(dirname(DEFAULT_PACKS_DIR), filePath));
    fetch(`http://${relayHost}:${relayPort}/play?file=${encoded}`, {
      headers: { "X-Volume": String(volume) },
    }).catch(() => {});
    return;
  }

  if (platform() === "darwin") {
    spawnDetached("afplay", ["-v", String(volume), filePath]);
    return;
  }

  if (platform() === "linux") {
    const paVol = Math.round(Math.max(0, Math.min(65536, volume * 65536)));
    const backends: string[][] = [
      ["pw-play", "--volume", String(volume), filePath],
      ["paplay", `--volume=${paVol}`, filePath],
      ["aplay", "-q", filePath],
    ];
    for (const [cmd, ...args] of backends) {
      if (commandExists(cmd)) {
        spawnDetached(cmd, args);
        return;
      }
    }
  }
}

function notify(title: string, body: string, config: PeonConfig) {
  if (!config.desktop_notifications) return;

  const relayHost = config.relay_host ?? process.env.PEON_RELAY_HOST;
  const relayPort = Number(config.relay_port ?? process.env.PEON_RELAY_PORT ?? 0);
  if ((process.env.SSH_CONNECTION || process.env.REMOTE_CONTAINERS || process.env.CODESPACES) && relayHost && relayPort) {
    fetch(`http://${relayHost}:${relayPort}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, message: body }),
    }).catch(() => {});
    return;
  }

  if (platform() === "darwin") {
    const script = `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`;
    spawnDetached("osascript", ["-e", script]);
  } else if (platform() === "linux" && commandExists("notify-send")) {
    spawnDetached("notify-send", [title, body]);
  }
}

function setTabTitle(title: string) {
  process.stdout.write(`\x1b]0;${title}\x07`);
}

export default function peonPing(pi: ExtensionAPI) {
  const config = loadConfig();
  if (config.enabled === false) return;

  const packsDir = process.env.OPENPEON_PACKS_DIR ?? DEFAULT_PACKS_DIR;
  const packName = config.default_pack;
  const packDir = join(packsDir, packName);
  const manifest = loadManifest(packDir);
  const projectName = basename(process.cwd());
  const lastEmitted: Partial<Record<CESPCategory, number>> = {};
  let progressTimer: NodeJS.Timeout | undefined;

  if (!manifest) {
    // Quietly do nothing until a pack is installed.
    return;
  }

  async function emit(category: CESPCategory, opts: { status?: string; notify?: boolean; title?: string } = {}) {
    const now = Date.now();
    const debounceMs = category === "task.complete" ? Math.max(config.debounce_ms, 5000) : config.debounce_ms;
    if ((lastEmitted[category] ?? 0) + debounceMs > now) return;
    lastEmitted[category] = now;

    if (opts.status) setTabTitle(`${projectName}: ${opts.status}`);
    if (existsSync(PAUSED_PATH)) return;
    if (config.categories[category] === false) return;

    if (category === "session.start" && config.session_start_cooldown_seconds > 0) {
      const state = loadState();
      const last = state.last_session_start_sound_time ?? 0;
      const nowSecs = now / 1000;
      if (nowSecs - last < config.session_start_cooldown_seconds) return;
      state.last_session_start_sound_time = nowSecs;
      saveState(state);
    }

    const state = loadState();
    const sound = pickSound(manifest, category, state);
    if (sound) {
      playSound(join(packDir, sound.file), config.volume, config);
      saveState(state);
    }

    if (opts.notify) {
      notify(opts.title ?? `${projectName}: ${opts.status ?? category}`, sound?.label ?? category, config);
    }
  }

  function startProgressTicker() {
    if (progressTimer) return;
    progressTimer = setInterval(() => {
      void emit("task.progress", { status: "working" });
    }, 30_000);
    progressTimer.unref?.();
  }

  function stopProgressTicker() {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = undefined;
  }

  pi.registerCommand("peon-ping-pause", {
    description: "Pause peon-ping sounds for Pi",
    handler: async (_args, ctx) => {
      mkdirSync(PLUGIN_DIR, { recursive: true });
      writeFileSync(PAUSED_PATH, "paused\n");
      ctx.ui.notify("peon-ping paused", "info");
    },
  });

  pi.registerCommand("peon-ping-resume", {
    description: "Resume peon-ping sounds for Pi",
    handler: async (_args, ctx) => {
      try { await unlink(PAUSED_PATH); } catch {}
      ctx.ui.notify("peon-ping resumed", "info");
    },
  });

  pi.on("session_start", async () => {
    await emit("session.start", { status: "ready" });
  });

  pi.on("session_shutdown", async () => {
    stopProgressTicker();
    await emit("session.end", { status: "bye" });
  });

  pi.on("input", async () => {
    // Rough rapid-prompt signal: Pi does not expose OpenCode's exact spam event.
    await emit("task.acknowledge", { status: "queued" });
  });

  pi.on("agent_start", async () => {
    startProgressTicker();
    await emit("task.acknowledge", { status: "working" });
  });

  pi.on("tool_execution_start", async () => {
    await emit("task.progress", { status: "working" });
  });

  pi.on("agent_end", async () => {
    stopProgressTicker();
    await emit("task.complete", {
      status: "done",
      notify: true,
      title: `${projectName} — Task complete`,
    });
  });

  pi.on("after_provider_response", async (event) => {
    if (event.status === 429) {
      await emit("resource.limit", { status: "rate limited", notify: true, title: `${projectName} — Rate limited` });
    } else if (event.status >= 400) {
      await emit("task.error", { status: "error", notify: true, title: `${projectName} — Provider error` });
    }
  });
}
