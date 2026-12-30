import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export function parseReviewerSpec(spec) {
  const raw = String(spec || "").trim();
  if (!raw) throw new Error("Empty reviewer specification");
  const idx = raw.indexOf(":");
  const driver = (idx === -1 ? raw : raw.slice(0, idx)).toLowerCase();
  const model = idx === -1 ? null : raw.slice(idx + 1).trim() || null;
  const supported = new Set(["claude", "codex", "pi", "openai", "ollama", "api", "mock"]);
  if (!supported.has(driver)) {
    throw new Error(`Unsupported driver "${driver}". Supported: ${[...supported].join(", ")}`);
  }
  return { driver, model, label: model ? `${driver}:${model}` : driver };
}

function which(bin) {
  try {
    return execFileSync("which", [bin], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

export async function detectDrivers() {
  const ollamaBase = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
  let ollamaUp = false;
  try {
    const res = await fetch(`${ollamaBase}/api/tags`, { signal: AbortSignal.timeout(1200) });
    ollamaUp = res.ok;
  } catch {}

  return [
    { driver: "claude", type: "cli", available: Boolean(which("claude")), detail: which("claude") || "not in PATH" },
    { driver: "codex", type: "cli", available: Boolean(which("codex")), detail: which("codex") || "not in PATH" },
    { driver: "pi", type: "cli", available: Boolean(which("pi")), detail: which("pi") || "not in PATH" },
    {
      driver: "openai",
      type: "api",
      available: Boolean(process.env.OPENAI_API_KEY),
      detail: process.env.OPENAI_API_KEY ? "OPENAI_API_KEY set" : "set OPENAI_API_KEY",
    },
    {
      driver: "ollama",
      type: "api",
      available: ollamaUp,
      detail: ollamaUp ? `reachable at ${ollamaBase}` : `not reachable at ${ollamaBase}`,
    },
    {
      driver: "api",
      type: "api",
      available: Boolean(process.env.AGENTGATE_API_BASE),
      detail: process.env.AGENTGATE_API_BASE || "set AGENTGATE_API_BASE (+ optional AGENTGATE_API_KEY)",
    },
  ];
}

function spawnWithStdin(cmd, args, { stdinText, timeoutMs, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 2000).unref();
        reject(new Error(`${cmd} timed out after ${Math.round(timeoutMs / 1000)}s`));
      }
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));

    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      }
    });

    if (stdinText !== null && stdinText !== undefined) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

async function runClaude({ model, prompt, timeoutMs, cwd }) {
  const args = ["-p", "--no-session-persistence", "--tools", "", "--output-format", "text"];
  if (model) args.push("--model", model);
  const res = await spawnWithStdin("claude", args, { stdinText: prompt, timeoutMs, cwd });
  if (res.code !== 0) {
    throw new Error(`claude exited ${res.code}: ${(res.stderr || res.stdout).trim().slice(0, 400)}`);
  }
  return res.stdout.trim();
}

async function runCodex({ model, prompt, timeoutMs, cwd }) {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "agentgate-codex-"));
  const outFile = path.join(tmpDir, "last-message.txt");
  try {
    const args = [
      "exec",
      "-s",
      "read-only",
      "--ephemeral",
      "--skip-git-repo-check",
      "-o",
      outFile,
    ];
    if (model) args.push("-m", model);
    args.push("-");

    const res = await spawnWithStdin("codex", args, { stdinText: prompt, timeoutMs, cwd });
    const text = existsSync(outFile) ? readFileSync(outFile, "utf8").trim() : res.stdout.trim();
    if (res.code !== 0 && !text) {
      throw new Error(`codex exited ${res.code}: ${(res.stderr || res.stdout).trim().slice(0, 400)}`);
    }
    return text;
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runPi({ model, prompt, timeoutMs, cwd }) {
  const args = ["-p", "--no-session", "--no-tools", "--no-extensions"];
  if (model) args.push("--model", model);
  // Pass prompt via stdin if large, or positional arg for guaranteed pi -p compatibility
  // Node spawn on macOS supports ARG_MAX ~1MB; fallback to stdin if prompt > 200KB.
  const useArg = Buffer.byteLength(prompt, "utf8") < 200_000;
  if (useArg) args.push(prompt);
  const res = await spawnWithStdin("pi", args, { stdinText: useArg ? null : prompt, timeoutMs, cwd });
  if (res.code !== 0) {
    throw new Error(`pi exited ${res.code}: ${(res.stderr || res.stdout).trim().slice(0, 400)}`);
  }
  return res.stdout.trim();
}

async function runOpenAiCompatible({ baseUrl, apiKey, model, prompt, timeoutMs }) {
  if (!model) {
    throw new Error(`API driver requires an explicit model (e.g. openai:gpt-4o-mini or ollama:llama3.1:8b)`);
  }
  const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const body = {
    model,
    temperature: 0.1,
    messages: [
      { role: "system", content: "You are a strict adversarial code reviewer. Return valid JSON only." },
      { role: "user", content: prompt },
    ],
  };

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from ${url}: ${errBody.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error(`API response missing choices[0].message.content`);
  }
  return content.trim();
}

export async function invokeDriver({ reviewer, prompt, timeoutMs = 120_000, cwd = process.cwd() }) {
  const startedAt = Date.now();
  let rawOutput;

  switch (reviewer.driver) {
    case "claude":
      rawOutput = await runClaude({ model: reviewer.model, prompt, timeoutMs, cwd });
      break;
    case "codex":
      rawOutput = await runCodex({ model: reviewer.model, prompt, timeoutMs, cwd });
      break;
    case "pi":
      rawOutput = await runPi({ model: reviewer.model, prompt, timeoutMs, cwd });
      break;
    case "openai": {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
      rawOutput = await runOpenAiCompatible({
        baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
        apiKey,
        model: reviewer.model || "gpt-4o-mini",
        prompt,
        timeoutMs,
      });
      break;
    }
    case "ollama": {
      const host = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
      rawOutput = await runOpenAiCompatible({
        baseUrl: `${host}/v1`,
        apiKey: "ollama",
        model: reviewer.model || process.env.OLLAMA_MODEL,
        prompt,
        timeoutMs,
      });
      break;
    }
    case "api": {
      const baseUrl = process.env.AGENTGATE_API_BASE;
      if (!baseUrl) throw new Error("AGENTGATE_API_BASE is not set");
      rawOutput = await runOpenAiCompatible({
        baseUrl,
        apiKey: process.env.AGENTGATE_API_KEY || "",
        model: reviewer.model || process.env.AGENTGATE_API_MODEL,
        prompt,
        timeoutMs,
      });
      break;
    }
    case "mock": {
      // Deterministic offline driver for tests and dry verification
      rawOutput = JSON.stringify({
        lens: "mock",
        summary: "Mock reviewer executed cleanly.",
        findings:
          reviewer.model === "block"
            ? [
                {
                  id: "mock-01",
                  severity: "block",
                  file: "app/Http/Controllers/BookingController.php",
                  line: 42,
                  claim: "Simulated push-blocking finding for verification",
                  evidence: "Booking::where('code', $code)->update(...)",
                  failure_scenario: "Unauthenticated caller mutates booking state without tenant ownership check.",
                  fix_hint: "Verify authenticated user or signed webhook signature before update.",
                  confidence: 0.9,
                },
              ]
            : [],
      });
      break;
    }
    default:
      throw new Error(`Unsupported driver: ${reviewer.driver}`);
  }

  return { rawOutput, durationMs: Date.now() - startedAt };
}
