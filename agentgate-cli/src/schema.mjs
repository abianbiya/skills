const VALID_SEVERITIES = new Set(["block", "warn", "note"]);

export function extractJson(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("Empty model output");

  // 1. Direct parse
  try {
    return JSON.parse(text);
  } catch {}

  // 2. Fenced ```json block
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {}
  }

  // 3. First outermost JSON object
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {}
  }

  throw new Error("Could not extract valid JSON object from reviewer output");
}

export function validateReviewerOutput(raw, { expectedLens, reviewerLabel }) {
  let parsed;
  try {
    parsed = typeof raw === "string" ? extractJson(raw) : raw;
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      summary: "",
      findings: [],
      rejectedFindings: [],
    };
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.findings)) {
    return {
      ok: false,
      error: 'Output JSON must be an object with a "findings" array',
      summary: "",
      findings: [],
      rejectedFindings: [],
    };
  }

  const valid = [];
  const rejected = [];

  for (let i = 0; i < parsed.findings.length; i++) {
    const f = parsed.findings[i];
    const reasons = [];

    if (!f || typeof f !== "object") {
      rejected.push({ raw: f, reasons: ["finding is not an object"] });
      continue;
    }

    const severity = String(f.severity || "").toLowerCase().trim();
    if (!VALID_SEVERITIES.has(severity)) {
      reasons.push(`invalid severity "${f.severity}"`);
    }

    const file = typeof f.file === "string" ? f.file.trim() : "";
    if (!file) reasons.push("missing non-empty file path");

    const line = Number.isInteger(f.line) && f.line >= 0 ? f.line : Number.parseInt(f.line, 10);
    if (!Number.isInteger(line) || line < 0) reasons.push("line must be integer >= 0");

    const claim = typeof f.claim === "string" ? f.claim.trim() : "";
    if (claim.length < 8) reasons.push("claim too short or missing");

    const evidence = typeof f.evidence === "string" ? f.evidence.trim() : "";
    if (evidence.length < 4) reasons.push("missing concrete diff evidence");

    const failureScenario = typeof f.failure_scenario === "string" ? f.failure_scenario.trim() : "";
    if (failureScenario.length < 12) reasons.push("missing concrete failure_scenario");

    const confidence = typeof f.confidence === "number" ? f.confidence : Number(f.confidence);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      reasons.push("confidence must be number in [0, 1]");
    }

    if (reasons.length > 0) {
      rejected.push({ raw: f, reasons });
      continue;
    }

    valid.push({
      id: typeof f.id === "string" && f.id.trim() ? f.id.trim() : `${expectedLens}-${String(i + 1).padStart(2, "0")}`,
      lens: expectedLens,
      reviewer: reviewerLabel,
      severity,
      file,
      line,
      claim,
      evidence,
      failure_scenario: failureScenario,
      fix_hint: typeof f.fix_hint === "string" ? f.fix_hint.trim() : "",
      confidence: Math.round(confidence * 100) / 100,
    });
  }

  return {
    ok: true,
    error: null,
    summary: typeof parsed.summary === "string" ? parsed.summary.trim() : "",
    findings: valid,
    rejectedFindings: rejected,
  };
}

export function computeVerdict(runs, { strict = false } = {}) {
  const succeeded = runs.filter((r) => r.ok);
  const failed = runs.filter((r) => !r.ok);

  if (succeeded.length === 0) {
    return { verdict: "ERROR", exitCode: 3, blocks: 0, warns: 0, notes: 0, failedRuns: failed.length };
  }

  const allFindings = succeeded.flatMap((r) => r.findings);
  const blocks = allFindings.filter((f) => f.severity === "block").length;
  const warns = allFindings.filter((f) => f.severity === "warn").length;
  const notes = allFindings.filter((f) => f.severity === "note").length;

  if (blocks > 0) {
    return { verdict: "BLOCK", exitCode: 2, blocks, warns, notes, failedRuns: failed.length };
  }
  if (warns > 0) {
    return { verdict: "WARN", exitCode: strict ? 2 : 0, blocks, warns, notes, failedRuns: failed.length };
  }
  if (failed.length > 0) {
    return { verdict: "INCOMPLETE", exitCode: 3, blocks, warns, notes, failedRuns: failed.length };
  }
  return { verdict: "SHIP", exitCode: 0, blocks, warns, notes, failedRuns: 0 };
}
