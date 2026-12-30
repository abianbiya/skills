// ponytail: proximity + Jaccard token clustering; upgrade to AST/embedding clustering only if false merges appear across >50 findings/PR
const SEV_RANK = { block: 0, warn: 1, note: 2 };

function tokenize(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

function normFile(f) {
  return String(f || "").replace(/^\.\//, "").trim();
}

function sameDefect(a, b) {
  if (normFile(a.file) !== normFile(b.file)) return false;
  const lineDist = Math.abs((a.line || 0) - (b.line || 0));
  const sim = jaccard(tokenize(`${a.claim} ${a.evidence}`), tokenize(`${b.claim} ${b.evidence}`));
  if (lineDist <= 12 && sim >= 0.18) return true;
  if (lineDist <= 3) return true;
  return sim >= 0.42;
}

export function clusterFindings(findings) {
  const sorted = [...findings].sort(
    (a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.confidence - a.confidence,
  );

  const groups = [];
  for (const f of sorted) {
    const match = groups.find((g) => g.some((m) => sameDefect(m, f)));
    if (match) {
      match.push(f);
    } else {
      groups.push([f]);
    }
  }

  const clusters = groups
    .map((members, idx) => {
      members.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.confidence - a.confidence);
      const lead = members[0];
      const reviewers = [...new Set(members.map((m) => m.reviewer))];
      const lenses = [...new Set(members.map((m) => m.lens))];
      return {
        cluster_id: `C${String(idx + 1).padStart(2, "0")}`,
        severity: lead.severity,
        file: normFile(lead.file),
        line: lead.line,
        claim: lead.claim,
        evidence: lead.evidence,
        failure_scenario: lead.failure_scenario,
        fix_hint: lead.fix_hint || members.find((m) => m.fix_hint)?.fix_hint || "",
        max_confidence: Math.max(...members.map((m) => m.confidence)),
        reviewers,
        lenses,
        corroborated: reviewers.length > 1,
        member_count: members.length,
        members: members.map((m) => ({
          id: m.id,
          reviewer: m.reviewer,
          lens: m.lens,
          severity: m.severity,
          line: m.line,
          confidence: m.confidence,
          claim: m.claim,
        })),
      };
    })
    .sort(
      (a, b) =>
        SEV_RANK[a.severity] - SEV_RANK[b.severity] ||
        Number(b.corroborated) - Number(a.corroborated) ||
        b.max_confidence - a.max_confidence,
    );

  const corroboratedCount = clusters.filter((c) => c.corroborated).length;
  const agreement = {
    raw_findings: findings.length,
    unique_clusters: clusters.length,
    corroborated_clusters: corroboratedCount,
    corroboration_rate: clusters.length > 0 ? Math.round((corroboratedCount / clusters.length) * 100) / 100 : 0,
  };

  return { clusters, agreement };
}
