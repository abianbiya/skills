// ponytail: git CLI collector + regex secret redaction; upgrade to gitleaks/tree-sitter if enterprise compliance requires AST-level DLP
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const SECRET_PATTERNS = [
  { name: "private_key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: "openai_key", re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: "github_token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: "aws_key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "bearer_token", re: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi },
  {
    name: "env_secret",
    re: /((?:API_KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|CLIENT_SECRET|SERVER_KEY|WEBHOOK_SECRET)\s*[:=]\s*["']?)([^\s"'`,;]{8,})(["']?)/gi,
    replace: "$1[REDACTED:env_secret]$3",
  },
];

export function redactSecrets(text) {
  let out = String(text || "");
  let count = 0;
  for (const p of SECRET_PATTERNS) {
    out = out.replace(p.re, (...args) => {
      count += 1;
      if (p.replace) {
        return `${args[1]}[REDACTED:${p.name}]${args[3]}`;
      }
      return `[REDACTED:${p.name}]`;
    });
  }
  return { text: out, redactionCount: count };
}

function git(repo, args) {
  return execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
}

function collectUntrackedDiffs(topLevel) {
  const list = git(topLevel, ["ls-files", "--others", "--exclude-standard"])
    .trim()
    .split("\n")
    .filter((f) => f && !f.startsWith(".agentgate/"));

  const files = [];
  const stats = [];
  const chunks = [];

  for (const rel of list) {
    const abs = path.join(topLevel, rel);
    if (!existsSync(abs)) continue;
    const st = statSync(abs);
    if (!st.isFile() || st.size > 200_000) continue;
    const buf = readFileSync(abs);
    if (buf.includes(0)) continue; // skip binary files

    const text = buf.toString("utf8");
    const lines = text.length === 0 ? [] : text.replace(/\n$/, "").split("\n");
    files.push(rel);
    stats.push(` ${rel} | ${lines.length} ${"+".repeat(Math.min(lines.length, 20))} (untracked)`);
    chunks.push(
      [
        `diff --git a/${rel} b/${rel}`,
        "new file mode 100644",
        "--- /dev/null",
        `+++ b/${rel}`,
        `@@ -0,0 +1,${lines.length} @@`,
        ...lines.map((l) => `+${l}`),
      ].join("\n"),
    );
  }

  return { files, stat: stats.join("\n"), diff: chunks.join("\n") };
}

export function collectReviewContext({
  repo = process.cwd(),
  range = "HEAD~1..HEAD",
  specPath = null,
  maxDiffChars = 80000,
}) {
  const absRepo = path.resolve(repo);
  const topLevel = git(absRepo, ["rev-parse", "--show-toplevel"]).trim();
  let headSha = "unborn";
  try {
    headSha = git(topLevel, ["rev-parse", "--short", "HEAD"]).trim();
  } catch {}

  let commits = "";
  let stat = "";
  let rawDiff = "";
  let files = [];

  if (range === "--staged" || range === "staged") {
    commits = "(staged working-tree changes)";
    stat = git(topLevel, ["diff", "--cached", "--stat"]).trim();
    files = git(topLevel, ["diff", "--cached", "--name-only"]).trim().split("\n").filter(Boolean);
    rawDiff = git(topLevel, ["diff", "--cached", "--unified=4"]);
  } else if (range === "--working" || range === "working") {
    commits = "(working-tree changes including untracked files)";
    const baseArgs = headSha === "unborn" ? [] : ["HEAD"];
    const trackedStat = git(topLevel, ["diff", "--stat", ...baseArgs]).trim();
    const trackedFiles = git(topLevel, ["diff", "--name-only", ...baseArgs]).trim().split("\n").filter(Boolean);
    const trackedDiff = git(topLevel, ["diff", "--unified=4", ...baseArgs]);
    const untracked = collectUntrackedDiffs(topLevel);

    files = [...new Set([...trackedFiles, ...untracked.files])];
    stat = [trackedStat, untracked.stat].filter(Boolean).join("\n");
    rawDiff = [trackedDiff.trimEnd(), untracked.diff].filter(Boolean).join("\n") + "\n";
  } else {
    commits = git(topLevel, ["log", "--oneline", range]).trim();
    stat = git(topLevel, ["diff", "--stat", range]).trim();
    files = git(topLevel, ["diff", "--name-only", range]).trim().split("\n").filter(Boolean);
    rawDiff = git(topLevel, ["diff", "--unified=4", range]);
  }

  if (!rawDiff.trim()) {
    throw new Error(`Empty diff for range "${range}" in ${topLevel}. Nothing to review.`);
  }

  const redacted = redactSecrets(rawDiff);
  let diff = redacted.text;
  let truncated = false;
  if (diff.length > maxDiffChars) {
    diff =
      diff.slice(0, maxDiffChars) +
      `\n\n[DIFF TRUNCATED at ${maxDiffChars} chars; original length ${redacted.text.length} chars]`;
    truncated = true;
  }

  let specText = null;
  let resolvedSpec = null;
  if (specPath) {
    resolvedSpec = path.isAbsolute(specPath) ? specPath : path.resolve(topLevel, specPath);
    if (!existsSync(resolvedSpec)) {
      throw new Error(`Spec file not found: ${resolvedSpec}`);
    }
    specText = redactSecrets(readFileSync(resolvedSpec, "utf8")).text;
  }

  const diffHash = createHash("sha256").update(rawDiff).digest("hex").slice(0, 12);

  return {
    repo: topLevel,
    headSha,
    range,
    diffHash,
    commits,
    stat,
    files,
    diff,
    truncated,
    redactionCount: redacted.redactionCount,
    specPath: resolvedSpec,
    specText,
  };
}
