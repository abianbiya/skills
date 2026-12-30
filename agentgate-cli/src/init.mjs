import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HOOK_MARKER = "# managed-by: agentgate";

function git(repo, args) {
  return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
}

export function loadRepoConfig(repoRoot) {
  const cfgPath = path.join(repoRoot, ".agentgate.json");
  if (!existsSync(cfgPath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(cfgPath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    throw new Error(`Invalid JSON in ${cfgPath}: ${err.message}`);
  }
}

export function initRepo({
  repo = process.cwd(),
  reviewers = ["claude", "codex"],
  lenses = ["correctness", "security"],
  mode = "split",
  strict = false,
  force = false,
} = {}) {
  const absRepo = path.resolve(repo);
  const topLevel = git(absRepo, ["rev-parse", "--show-toplevel"]);
  const hooksDirRel = git(topLevel, ["rev-parse", "--git-path", "hooks"]);
  const hooksDir = path.isAbsolute(hooksDirRel) ? hooksDirRel : path.resolve(topLevel, hooksDirRel);

  mkdirSync(hooksDir, { recursive: true });
  const hookPath = path.join(hooksDir, "pre-push");

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf8");
    if (!existing.includes(HOOK_MARKER) && !force) {
      throw new Error(
        `Existing pre-push hook found at ${hookPath} (not managed by AgentGate). Re-run with --force to overwrite.`,
      );
    }
  }

  const hookScript = `#!/usr/bin/env sh
${HOOK_MARKER}
# Bypass once with: SKIP_AGENTGATE=1 git push

if [ "\${SKIP_AGENTGATE:-0}" = "1" ]; then
  echo "[agentgate] SKIP_AGENTGATE=1 set; skipping pre-push review."
  exit 0
fi

if ! command -v agentgate >/dev/null 2>&1; then
  echo "[agentgate] CLI not found in PATH. Run 'npm install -g @abianbiya/agentgate' or set SKIP_AGENTGATE=1."
  exit 1
fi

UPSTREAM=$(git rev-parse --abbrev-ref --symbolic-full-name @{u} 2>/dev/null || true)
if [ -n "$UPSTREAM" ]; then
  RANGE="$UPSTREAM..HEAD"
else
  RANGE="HEAD~1..HEAD"
fi

if [ -z "$(git diff --name-only "$RANGE" 2>/dev/null)" ]; then
  exit 0
fi

exec agentgate review "$RANGE"
`;

  writeFileSync(hookPath, hookScript, "utf8");
  chmodSync(hookPath, 0o755);

  const configPath = path.join(topLevel, ".agentgate.json");
  let configWritten = false;
  if (!existsSync(configPath) || force) {
    const cfg = {
      reviewers,
      lenses,
      mode,
      strict,
      timeoutSec: 120,
    };
    writeFileSync(configPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
    configWritten = true;
  }

  return { repo: topLevel, hookPath, configPath, configWritten };
}
