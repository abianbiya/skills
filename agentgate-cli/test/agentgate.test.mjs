import test from "node:test";
import assert from "node:assert/strict";
import { redactSecrets } from "../src/diff.mjs";
import { extractJson, validateReviewerOutput, computeVerdict } from "../src/schema.mjs";
import { parseReviewerSpec } from "../src/drivers.mjs";
import { clusterFindings } from "../src/cluster.mjs";
import { formatMarkdown } from "../src/format.mjs";
import { initRepo } from "../src/init.mjs";
import { runAgentGate } from "../src/run.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

test("redactSecrets masks API keys, bearer tokens, and env passwords", () => {
  const sample = `
    OPENAI_API_KEY=sk-proj-1234567890abcdefghijklmnop
    Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc
    DB_PASSWORD="supersecretpassword123"
  `;
  const res = redactSecrets(sample);
  assert.ok(res.redactionCount >= 3);
  assert.doesNotMatch(res.text, /sk-proj-12345/);
  assert.doesNotMatch(res.text, /supersecretpassword123/);
  assert.doesNotMatch(res.text, /eyJhbGci/);
});

test("parseReviewerSpec preserves colons inside model names", () => {
  assert.deepEqual(parseReviewerSpec("ollama:gemma4:e4b"), {
    driver: "ollama",
    model: "gemma4:e4b",
    label: "ollama:gemma4:e4b",
  });
  assert.deepEqual(parseReviewerSpec("claude"), {
    driver: "claude",
    model: null,
    label: "claude",
  });
});

test("extractJson handles fenced JSON blocks and surrounding prose", () => {
  const raw = 'Here is the review:\n```json\n{"lens":"security","summary":"ok","findings":[]}\n```';
  const parsed = extractJson(raw);
  assert.equal(parsed.lens, "security");
  assert.deepEqual(parsed.findings, []);
});

test("validateReviewerOutput accepts grounded findings and rejects vague prose", () => {
  const raw = {
    lens: "security",
    summary: "Checked auth boundaries.",
    findings: [
      {
        id: "sec-01",
        severity: "block",
        file: "app/Http/Controllers/BookingController.php",
        line: 88,
        claim: "Missing tenant ownership verification on booking update",
        evidence: "$booking = Booking::findOrFail($id); $booking->update($request->all());",
        failure_scenario:
          "Authenticated user from Tenant A sends PUT /bookings/{id} with Tenant B booking ID and overwrites schedule.",
        fix_hint: "Scope query by current tenant_id and validate allowed fields.",
        confidence: 0.92,
      },
      {
        id: "sec-02",
        severity: "warn",
        file: "",
        line: -1,
        claim: "Bad",
        evidence: "",
        failure_scenario: "too short",
        confidence: 2.5,
      },
    ],
  };

  const out = validateReviewerOutput(raw, { expectedLens: "security", reviewerLabel: "codex" });
  assert.equal(out.ok, true);
  assert.equal(out.findings.length, 1);
  assert.equal(out.rejectedFindings.length, 1);
  assert.equal(out.findings[0].reviewer, "codex");
});

test("computeVerdict maps blocks, warns, strict mode, and total failure properly", () => {
  assert.equal(computeVerdict([{ ok: false, findings: [] }]).verdict, "ERROR");
  assert.equal(computeVerdict([{ ok: false, findings: [] }]).exitCode, 3);

  assert.equal(computeVerdict([{ ok: true, findings: [] }]).verdict, "SHIP");
  assert.equal(computeVerdict([{ ok: true, findings: [] }]).exitCode, 0);

  const warnRun = [{ ok: true, findings: [{ severity: "warn" }] }];
  assert.equal(computeVerdict(warnRun, { strict: false }).exitCode, 0);
  assert.equal(computeVerdict(warnRun, { strict: true }).exitCode, 2);

  const blockRun = [{ ok: true, findings: [{ severity: "block" }] }];
  assert.equal(computeVerdict(blockRun).verdict, "BLOCK");
  assert.equal(computeVerdict(blockRun).exitCode, 2);
});

test("clusterFindings merges corroborated cross-reviewer findings and keeps distinct files separate", () => {
  const { clusters, agreement } = clusterFindings([
    {
      id: "c-01",
      lens: "correctness",
      reviewer: "claude",
      severity: "warn",
      file: "app/BookingController.php",
      line: 530,
      claim: "Per-session duration cap is not validated server-side",
      evidence: "$oldDuration = $session->count();",
      failure_scenario: "Modified PATCH expands paid session duration without extra charge.",
      fix_hint: "Reject duration > $oldDuration.",
      confidence: 0.85,
    },
    {
      id: "s-01",
      lens: "security",
      reviewer: "codex",
      severity: "block",
      file: "./app/BookingController.php",
      line: 532,
      claim: "Duration limit enforced only in browser allows unpaid extra hours",
      evidence: "$oldDuration = $session->count();",
      failure_scenario: "Attacker sends PATCH with duration=4 on a paid 2-hour session.",
      fix_hint: "Enforce max duration on server.",
      confidence: 0.99,
    },
    {
      id: "c-02",
      lens: "correctness",
      reviewer: "claude",
      severity: "warn",
      file: "resources/views/booking_detail.blade.php",
      line: 28,
      claim: "WhatsApp receipt duration multiplies first session hours by session count",
      evidence: "($waSessions->first()['hours'] ?? 0) . ' jam'",
      failure_scenario: "Shortening week 1 prints wrong total hours on WA text.",
      fix_hint: "Sum actual hours when sessions differ.",
      confidence: 0.95,
    },
  ]);

  assert.equal(agreement.raw_findings, 3);
  assert.equal(agreement.unique_clusters, 2);
  assert.equal(agreement.corroborated_clusters, 1);
  assert.equal(agreement.corroboration_rate, 0.5);
  assert.equal(clusters[0].severity, "block");
  assert.equal(clusters[0].corroborated, true);
  assert.deepEqual(clusters[0].reviewers.sort(), ["claude", "codex"]);
});

test("initRepo installs pre-push hook + config and refuses to clobber foreign hooks without --force", () => {
  const tmpRepo = mkdtempSync(path.join(os.tmpdir(), "agentgate-init-"));
  try {
    const git = (args) => execFileSync("git", ["-C", tmpRepo, ...args], { stdio: "ignore" });
    git(["init"]);
    const hookPath = path.join(tmpRepo, ".git", "hooks", "pre-push");
    writeFileSync(hookPath, "#!/usr/bin/env sh\necho foreign hook\n");

    assert.throws(() => initRepo({ repo: tmpRepo }), /Existing pre-push hook/);

    const res = initRepo({ repo: tmpRepo, force: true, reviewers: ["claude", "pi"] });
    assert.ok(existsSync(res.hookPath));
    assert.ok(existsSync(res.configPath));
    assert.match(readFileSync(res.hookPath, "utf8"), /managed-by: agentgate/);
    const cfg = JSON.parse(readFileSync(res.configPath, "utf8"));
    assert.deepEqual(cfg.reviewers, ["claude", "pi"]);
  } finally {
    rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("runAgentGate loads .agentgate.json defaults and formats Markdown report", async () => {
  const tmpRepo = mkdtempSync(path.join(os.tmpdir(), "agentgate-repo-"));
  try {
    const git = (args) => execFileSync("git", ["-C", tmpRepo, ...args], { stdio: "ignore" });
    git(["init"]);
    git(["config", "user.email", "test@abianbiya.id"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(path.join(tmpRepo, "index.php"), "<?php echo 'v1';\n");
    writeFileSync(
      path.join(tmpRepo, ".agentgate.json"),
      JSON.stringify({ reviewers: ["mock", "mock:block"], lenses: ["security"], mode: "paired" }),
    );
    git(["add", "."]);
    git(["commit", "-m", "initial"]);

    writeFileSync(path.join(tmpRepo, "index.php"), "<?php echo $_GET['name'];\n");
    git(["add", "."]);
    git(["commit", "-m", "unsafe echo"]);

    const { ledger } = await runAgentGate({
      repo: tmpRepo,
      range: "HEAD~1..HEAD",
      saveLedger: false,
    });

    assert.equal(ledger.schema_version, "agentgate.run.v2");
    assert.equal(ledger.verdict, "BLOCK");
    assert.equal(ledger.exit_code, 2);
    assert.equal(ledger.clusters.length, 1);

    const md = formatMarkdown(ledger, null);
    assert.match(md, /## AgentGate Review — `BLOCK`/);
    assert.match(md, /BookingController\.php:42/);
  } finally {
    rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("working diff includes brand-new untracked text files and skips binary files", async () => {
  const tmpRepo = mkdtempSync(path.join(os.tmpdir(), "agentgate-untracked-"));
  try {
    const git = (args) => execFileSync("git", ["-C", tmpRepo, ...args], { stdio: "ignore" });
    git(["init"]);
    git(["config", "user.email", "test@abianbiya.id"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(path.join(tmpRepo, "base.txt"), "hello\n");
    git(["add", "."]);
    git(["commit", "-m", "initial"]);

    writeFileSync(path.join(tmpRepo, "new-controller.php"), "<?php\n// brand new file\necho 1;\n");
    writeFileSync(path.join(tmpRepo, "logo.bin"), Buffer.from([0x00, 0x01, 0x02, 0xff]));

    const { ledger } = await runAgentGate({
      repo: tmpRepo,
      range: "working",
      reviewers: ["mock"],
      lenses: ["security"],
      saveLedger: false,
    });

    assert.ok(ledger.files_changed.includes("new-controller.php"));
    assert.ok(!ledger.files_changed.includes("logo.bin"));
    assert.equal(ledger.verdict, "SHIP");
  } finally {
    rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("excludeSelf removes author driver and fails loudly if no independent reviewer remains", async () => {
  const tmpRepo = mkdtempSync(path.join(os.tmpdir(), "agentgate-self-"));
  try {
    const git = (args) => execFileSync("git", ["-C", tmpRepo, ...args], { stdio: "ignore" });
    git(["init"]);
    git(["config", "user.email", "test@abianbiya.id"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(path.join(tmpRepo, "a.js"), "export const x = 1;\n");
    git(["add", "."]);
    git(["commit", "-m", "init"]);
    writeFileSync(path.join(tmpRepo, "a.js"), "export const x = 2;\n");

    const { ledger } = await runAgentGate({
      repo: tmpRepo,
      range: "working",
      reviewers: ["claude", "mock"],
      excludeSelf: "claude",
      lenses: ["correctness"],
      saveLedger: false,
    });

    assert.equal(ledger.excluded_self, "claude");
    assert.equal(ledger.runs.length, 1);
    assert.equal(ledger.runs[0].driver, "mock");

    await assert.rejects(
      () =>
        runAgentGate({
          repo: tmpRepo,
          range: "working",
          reviewers: ["claude"],
          excludeSelf: "claude",
          lenses: ["correctness"],
          saveLedger: false,
        }),
      /All reviewers.*excluded by --exclude-self claude/,
    );
  } finally {
    rmSync(tmpRepo, { recursive: true, force: true });
  }
});
