import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TICKET_ID_PATTERN = /[A-Z]+-\d{4}/g;

function findTicketIds(text: string): string[] {
  return [...new Set(text.match(TICKET_ID_PATTERN) ?? [])];
}

function extractStatus(content: string): string | null {
  const match = content.match(/^\*\*Status:\*\*\s*(.+)$/m);
  return match ? match[1].trim() : null;
}

function buildReminder(ticketId: string, status: string): string | null {
  if (status === "Open") {
    return (
      `Ticket ${ticketId} has status 'Open'. ` +
      `If you're working on it, update status to 'In Progress'. ` +
      `If this commit completes it, update to 'Done'. ` +
      `Remember to stage the ticket file after updating.`
    );
  }

  if (status === "In Progress") {
    return (
      `Ticket ${ticketId} has status 'In Progress'. ` +
      `If this commit completes it, update status to 'Done'. ` +
      `Remember to stage the ticket file after updating.`
    );
  }

  return null;
}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout;
}

async function findTicketFile(ticketId: string, cwd: string): Promise<string | null> {
  const ticketsDir = join(cwd, "thoughts", "shared", "tickets");
  try {
    const { stdout } = await execFileAsync("find", [ticketsDir, "-name", `*${ticketId}*`, "-type", "f"], { cwd });
    return stdout.trim().split("\n").filter(Boolean)[0] ?? null;
  } catch {
    return null;
  }
}

async function sendNotification(title: string, message: string) {
  try {
    await execFileAsync("notify-send", [title, message]);
  } catch {
    // notify-send not available; ignore.
  }
}

export default function ticketReminder(pi: ExtensionAPI) {
  const gitCommandsToCheck = new Map<string, string>();

  pi.on("tool_call", async (event) => {
    if (!isToolCallEventType("bash", event)) return;

    const command = event.input.command?.trim() ?? "";
    if (command.startsWith("git add") || command.startsWith("git commit")) {
      gitCommandsToCheck.set(event.toolCallId, command);
    }
  });

  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName !== "bash") return;
    if (!gitCommandsToCheck.has(event.toolCallId)) return;
    gitCommandsToCheck.delete(event.toolCallId);

    try {
      const stagedFiles = await git(["diff", "--cached", "--name-only"], ctx.cwd).catch(() => "");
      let ticketIds = findTicketIds(stagedFiles);

      if (ticketIds.length === 0) {
        const log = await git(["log", "--oneline", "-10"], ctx.cwd).catch(() => "");
        ticketIds = findTicketIds(log);
      }

      if (ticketIds.length === 0) return;

      const reminders: string[] = [];
      for (const ticketId of ticketIds) {
        const ticketFile = await findTicketFile(ticketId, ctx.cwd);
        if (!ticketFile) continue;

        const content = await readFile(ticketFile, "utf8").catch(() => null);
        if (!content) continue;

        const status = extractStatus(content);
        if (!status) continue;

        const reminder = buildReminder(ticketId, status);
        if (reminder) reminders.push(reminder);
      }

      if (reminders.length === 0) return;

      const reminderText = `\n\nTicket status reminder:\n${reminders.join("\n\n")}`;
      return {
        content: [
          ...event.content,
          { type: "text", text: reminderText },
        ],
      };
    } catch {
      // Never break the workflow if ticket checking fails.
    }
  });

  pi.on("agent_end", async () => {
    await sendNotification("Pi", "Agent needs your input or has completed the task.");
  });
}
