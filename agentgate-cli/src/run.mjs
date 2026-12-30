import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { collectReviewContext } from "./diff.mjs";
import { buildReviewPrompt, resolveLenses } from "./lenses.mjs";
import { invokeDriver, parseReviewerSpec } from "./drivers.mjs";
import { computeVerdict, validateReviewerOutput } from "./schema.mjs";
import { clusterFindings } from "./cluster.mjs";
import { loadRepoConfig } from "./init.mjs";

export async function runAgentGate(options) {
  const repoOpt = options.repo || process.cwd();
  const range = options.range || "HEAD~1..HEAD";
  const maxDiffChars = options.maxDiffChars ?? 80_000;

  const context = collectReviewContext({
    repo: repoOpt,
    range,
    specPath: options.specPath ?? null,
    maxDiffChars,
  });

  const repoCfg = loadRepoConfig(context.repo);

  const reviewerSpecs = options.reviewers ?? repoCfg.reviewers ?? ["claude", "codex"];
  const lensInput = options.lenses ?? repoCfg.lenses ?? ["correctness", "security", "compat"];
  const mode = options.mode ?? repoCfg.mode ?? "paired";
  const strict = options.strict ?? repoCfg.strict ?? false;
  const timeoutMs = options.timeoutMs ?? (repoCfg.timeoutSec ? repoCfg.timeoutSec * 1000 : 120_000);
  const saveLedger = options.saveLedger ?? true;
  const outDir = options.outDir ?? null;
  const onProgress = options.onProgress ?? (() => {});

  const excludeSelfRaw = options.excludeSelf ?? process.env.AGENTGATE_SELF ?? null;
  const excludeSelf = excludeSelfRaw ? String(excludeSelfRaw).trim().toLowerCase() : null;

  const parsedReviewers = reviewerSpecs.map(parseReviewerSpec);
  const reviewers = excludeSelf
    ? parsedReviewers.filter((r) => r.driver !== excludeSelf)
    : parsedReviewers;
  const lenses = resolveLenses(lensInput);

  if (reviewers.length === 0) {
    if (excludeSelf) {
      throw new Error(
        `All reviewers (${reviewerSpecs.join(", ")}) were excluded by --exclude-self ${excludeSelf}. Pass at least one independent family via --reviewers (e.g. codex, pi, or ollama:<model>).`,
      );
    }
    throw new Error("At least one reviewer is required");
  }

  const tasks = [];
  if (mode === "split") {
    lenses.forEach((lens, idx) => {
      tasks.push({ reviewer: reviewers[idx % reviewers.length], lens });
    });
  } else {
    for (const reviewer of reviewers) {
      for (const lens of lenses) {
        tasks.push({ reviewer, lens });
      }
    }
  }

  onProgress({
    event: "plan",
    repo: context.repo,
    range: context.range,
    headSha: context.headSha,
    files: context.files.length,
    diffChars: context.diff.length,
    redactionCount: context.redactionCount,
    truncated: context.truncated,
    taskCount: tasks.length,
    tasks: tasks.map((t) => `${t.reviewer.label}/${t.lens}`),
  });

  const startedAt = Date.now();

  const runs = await Promise.all(
    tasks.map(async ({ reviewer, lens }) => {
      const prompt = buildReviewPrompt({ lens, context });
      try {
        const { rawOutput, durationMs } = await invokeDriver({
          reviewer,
          prompt,
          timeoutMs,
          cwd: context.repo,
        });
        const validated = validateReviewerOutput(rawOutput, {
          expectedLens: lens,
          reviewerLabel: reviewer.label,
        });
        const record = {
          reviewer: reviewer.label,
          driver: reviewer.driver,
          model: reviewer.model,
          lens,
          ok: validated.ok,
          durationMs,
          error: validated.error,
          summary: validated.summary,
          findings: validated.findings,
          rejectedFindings: validated.rejectedFindings,
        };
        onProgress({ event: "done", record });
        return record;
      } catch (err) {
        const record = {
          reviewer: reviewer.label,
          driver: reviewer.driver,
          model: reviewer.model,
          lens,
          ok: false,
          durationMs: 0,
          error: err.message,
          summary: "",
          findings: [],
          rejectedFindings: [],
        };
        onProgress({ event: "done", record });
        return record;
      }
    }),
  );

  const summary = computeVerdict(runs, { strict });
  const allFindings = runs.filter((r) => r.ok).flatMap((r) => r.findings);
  const { clusters, agreement } = clusterFindings(allFindings);
  const totalDurationMs = Date.now() - startedAt;

  const ledger = {
    schema_version: "agentgate.run.v2",
    timestamp: new Date().toISOString(),
    repo: context.repo,
    range: context.range,
    head_sha: context.headSha,
    diff_hash: context.diffHash,
    files_changed: context.files,
    diff_chars: context.diff.length,
    diff_truncated: context.truncated,
    secrets_redacted: context.redactionCount,
    spec_path: context.specPath,
    mode,
    strict,
    excluded_self: excludeSelf,
    verdict: summary.verdict,
    exit_code: summary.exitCode,
    counts: {
      block: summary.blocks,
      warn: summary.warns,
      note: summary.notes,
      failed_runs: summary.failedRuns,
      rejected_findings: runs.reduce((acc, r) => acc + r.rejectedFindings.length, 0),
    },
    agreement,
    clusters,
    duration_ms: totalDurationMs,
    runs,
  };

  let ledgerPath = null;
  if (saveLedger) {
    const dir = outDir ? path.resolve(outDir) : path.join(context.repo, ".agentgate", "runs");
    mkdirSync(dir, { recursive: true });
    const stamp = ledger.timestamp.replace(/[:.]/g, "-").slice(0, 19);
    ledgerPath = path.join(dir, `${stamp}-${context.headSha}-${context.diffHash.slice(0, 6)}.json`);
    writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  }

  return { ledger, ledgerPath };
}
