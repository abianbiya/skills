export function formatText(ledger, ledgerPath) {
  const lines = [];
  lines.push("");
  lines.push(`=== AGENTGATE VERDICT: ${ledger.verdict} ===`);
  lines.push(
    `Repo: ${ledger.repo} | Range: ${ledger.range} (${ledger.head_sha}) | Files: ${ledger.files_changed.length} | Duration: ${(ledger.duration_ms / 1000).toFixed(1)}s`,
  );
  lines.push(
    `Findings: ${ledger.counts.block} block, ${ledger.counts.warn} warn, ${ledger.counts.note} note (${ledger.agreement.unique_clusters} unique, ${ledger.agreement.corroborated_clusters} corroborated) | Failed runs: ${ledger.counts.failed_runs} | Rejected prose: ${ledger.counts.rejected_findings}`,
  );
  if (ledger.secrets_redacted > 0) {
    lines.push(`Security: Redacted ${ledger.secrets_redacted} potential secret(s) before dispatch.`);
  }
  lines.push("");

  if (ledger.clusters.length === 0) {
    lines.push("No validated defects reported.");
  } else {
    for (const c of ledger.clusters) {
      const corr = c.corroborated ? ` · CORROBORATED (${c.reviewers.join(" + ")})` : "";
      lines.push(
        `[${c.severity.toUpperCase()}] ${c.cluster_id} (${c.reviewers.join(", ")} · ${c.lenses.join(", ")} · conf=${c.max_confidence}${corr}) ${c.file}:${c.line}`,
      );
      lines.push(`  Claim:    ${c.claim}`);
      lines.push(`  Evidence: ${c.evidence}`);
      lines.push(`  Failure:  ${c.failure_scenario}`);
      if (c.fix_hint) lines.push(`  Fix:      ${c.fix_hint}`);
      lines.push("");
    }
  }

  const failed = ledger.runs.filter((r) => !r.ok);
  if (failed.length > 0) {
    lines.push("Driver / Schema Errors:");
    for (const r of failed) {
      lines.push(`  - ${r.reviewer}/${r.lens}: ${r.error}`);
    }
    lines.push("");
  }

  if (ledgerPath) {
    lines.push(`Ledger saved: ${ledgerPath}`);
  }
  return lines.join("\n");
}

function escPipe(s) {
  return String(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function formatMarkdown(ledger, ledgerPath) {
  const icon =
    ledger.verdict === "SHIP"
      ? "PASS"
      : ledger.verdict === "WARN"
        ? "WARN"
        : ledger.verdict === "BLOCK"
          ? "BLOCK"
          : "ERROR";

  const lines = [];
  lines.push(`## AgentGate Review — \`${icon}\``);
  lines.push("");
  lines.push(
    `**Range:** \`${ledger.range}\` (\`${ledger.head_sha}\`) · **Files:** ${ledger.files_changed.length} · **Duration:** ${(ledger.duration_ms / 1000).toFixed(1)}s · **Unique Findings:** ${ledger.agreement.unique_clusters} (${ledger.agreement.corroborated_clusters} corroborated)`,
  );
  if (ledger.secrets_redacted > 0) {
    lines.push(`> Redacted ${ledger.secrets_redacted} potential secret(s) before reviewer dispatch.`);
  }
  lines.push("");

  if (ledger.clusters.length === 0) {
    lines.push("No push-blocking or warning defects found across reviewers.");
    lines.push("");
  } else {
    lines.push("| ID | Severity | Location | Reviewers | Claim |");
    lines.push("|---|---|---|---|---|");
    for (const c of ledger.clusters) {
      const rev = c.corroborated ? `**${c.reviewers.join(" + ")}**` : c.reviewers.join(", ");
      lines.push(
        `| ${c.cluster_id} | \`${c.severity.toUpperCase()}\` | \`${escPipe(c.file)}:${c.line}\` | ${escPipe(rev)} | ${escPipe(c.claim)} |`,
      );
    }
    lines.push("");

    for (const c of ledger.clusters) {
      lines.push(`<details${c.severity === "block" ? " open" : ""}>`);
      lines.push(
        `<summary><strong>[${c.severity.toUpperCase()}] ${c.cluster_id}</strong> — <code>${c.file}:${c.line}</code> (${c.reviewers.join(", ")}, conf=${c.max_confidence})</summary>`,
      );
      lines.push("");
      lines.push(`- **Claim:** ${c.claim}`);
      lines.push(`- **Evidence:** \`${c.evidence.replace(/`/g, "'")}\``);
      lines.push(`- **Failure Scenario:** ${c.failure_scenario}`);
      if (c.fix_hint) lines.push(`- **Suggested Fix:** ${c.fix_hint}`);
      lines.push("");
      lines.push("</details>");
      lines.push("");
    }
  }

  lines.push("### Reviewer Runs");
  lines.push("");
  lines.push("| Reviewer | Lens | Status | Findings | Rejected Prose | Time |");
  lines.push("|---|---|---|---|---|---|");
  for (const r of ledger.runs) {
    const st = r.ok ? "OK" : `ERR: ${escPipe(r.error).slice(0, 60)}`;
    lines.push(
      `| \`${escPipe(r.reviewer)}\` | \`${r.lens}\` | ${st} | ${r.findings.length} | ${r.rejectedFindings.length} | ${(r.durationMs / 1000).toFixed(1)}s |`,
    );
  }

  if (ledgerPath) {
    lines.push("");
    lines.push(`_Ledger: \`${ledgerPath}\`_`);
  }
  return lines.join("\n");
}
