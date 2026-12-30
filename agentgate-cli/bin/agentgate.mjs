#!/usr/bin/env node
import { detectDrivers } from "../src/drivers.mjs";
import { runAgentGate } from "../src/run.mjs";
import { formatMarkdown, formatText } from "../src/format.mjs";
import { initRepo } from "../src/init.mjs";

const HELP = `agentgate — Cross-harness adversarial code & speclet review CLI (v0.2)

USAGE:
  agentgate review [range] [options]
  agentgate init [options]
  agentgate drivers
  agentgate --help

RANGE (default: HEAD~1..HEAD):
  origin/main..HEAD      Review unpushed commits
  HEAD~3..HEAD           Review last 3 commits
  staged                 Review staged changes (git diff --cached)
  working                Review working-tree changes vs HEAD (includes new untracked files)

REVIEW OPTIONS:
  --repo <dir>           Target git repository (default: cwd)
  --reviewers <list>     Comma-separated driver[:model] list (default: .agentgate.json or claude,codex)
                         Drivers: claude, codex, pi, openai, ollama, api
  --exclude-self <drv>   Exclude author's own driver family (or set AGENTGATE_SELF=<drv>)
  --lenses <list>        Comma-separated lenses (default: correctness,security,compat)
  --mode <paired|split>  paired = every reviewer runs every lens (default)
                         split  = round-robin lenses across reviewers (faster/cheaper)
  --spec <path>          Optional .speclet or design contract markdown file
  --format <text|md|json> Output format (default: text; shorthands: --markdown, --json)
  --strict               Exit code 2 on WARN findings as well as BLOCK
  --timeout <sec>        Per-reviewer timeout in seconds (default: 120)
  --max-diff <chars>     Max diff characters sent to reviewers (default: 80000)
  --out <dir>            Custom directory for run ledger JSON (default: <repo>/.agentgate/runs)
  --no-ledger            Do not write run ledger JSON to disk

INIT OPTIONS (installs .git/hooks/pre-push + .agentgate.json):
  --repo <dir>           Target git repository (default: cwd)
  --reviewers <list>     Default reviewers for .agentgate.json (default: claude,codex)
  --lenses <list>        Default lenses (default: correctness,security)
  --mode <paired|split>  Default mode (default: split)
  --strict               Enable strict mode in .agentgate.json
  --force                Overwrite existing non-AgentGate pre-push hook or .agentgate.json

EXIT CODES:
  0  SHIP (or WARN without --strict)
  2  BLOCK (or WARN with --strict)
  3  ERROR / INCOMPLETE
`;

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    return { cmd: "help" };
  }
  const cmd = args[0];
  if (cmd === "drivers") return { cmd: "drivers" };
  if (cmd !== "review" && cmd !== "init") {
    throw new Error(`Unknown command "${cmd}". Run "agentgate --help".`);
  }

  const opts = {
    cmd,
    range: "HEAD~1..HEAD",
    repo: process.cwd(),
    reviewers: undefined,
    excludeSelf: undefined,
    lenses: undefined,
    mode: undefined,
    specPath: null,
    strict: undefined,
    timeoutMs: undefined,
    maxDiffChars: 80_000,
    saveLedger: true,
    outDir: null,
    format: "text",
    force: false,
  };

  let positionalRangeSet = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    const next = () => {
      if (i + 1 >= args.length) throw new Error(`Missing value for ${a}`);
      return args[++i];
    };
    if (!a.startsWith("-") && cmd === "review" && !positionalRangeSet) {
      opts.range = a;
      positionalRangeSet = true;
    } else if (a === "--repo") {
      opts.repo = next();
    } else if (a === "--reviewers") {
      opts.reviewers = next().split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--exclude-self") {
      opts.excludeSelf = next().trim().toLowerCase();
    } else if (a === "--lenses") {
      opts.lenses = next().split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--mode") {
      const m = next();
      if (m !== "paired" && m !== "split") throw new Error(`Invalid --mode "${m}". Use paired or split.`);
      opts.mode = m;
    } else if (a === "--spec") {
      opts.specPath = next();
    } else if (a === "--strict") {
      opts.strict = true;
    } else if (a === "--timeout") {
      const sec = Number(next());
      if (!Number.isFinite(sec) || sec < 5) throw new Error("--timeout must be >= 5 seconds");
      opts.timeoutMs = sec * 1000;
    } else if (a === "--max-diff") {
      const n = Number(next());
      if (!Number.isFinite(n) || n < 1000) throw new Error("--max-diff must be >= 1000");
      opts.maxDiffChars = n;
    } else if (a === "--out") {
      opts.outDir = next();
    } else if (a === "--no-ledger") {
      opts.saveLedger = false;
    } else if (a === "--json") {
      opts.format = "json";
    } else if (a === "--markdown" || a === "--md") {
      opts.format = "md";
    } else if (a === "--format") {
      const f = next().toLowerCase();
      if (!["text", "md", "markdown", "json"].includes(f)) {
        throw new Error(`Invalid --format "${f}". Use text, md, or json.`);
      }
      opts.format = f === "markdown" ? "md" : f;
    } else if (a === "--force") {
      opts.force = true;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return opts;
}

async function main() {
  const parsed = parseArgs(process.argv);

  if (parsed.cmd === "help") {
    console.log(HELP);
    return;
  }

  if (parsed.cmd === "drivers") {
    const list = await detectDrivers();
    console.log("Available AgentGate Drivers:\n");
    for (const d of list) {
      const mark = d.available ? "OK  " : "MISS";
      console.log(`  [${mark}] ${d.driver.padEnd(8)} (${d.type})  ${d.detail}`);
    }
    return;
  }

  if (parsed.cmd === "init") {
    const res = initRepo({
      repo: parsed.repo,
      reviewers: parsed.reviewers || ["claude", "codex"],
      lenses: parsed.lenses || ["correctness", "security"],
      mode: parsed.mode || "split",
      strict: Boolean(parsed.strict),
      force: parsed.force,
    });
    console.log(`AgentGate initialized for ${res.repo}`);
    console.log(`  Hook installed: ${res.hookPath}`);
    console.log(`  Config:         ${res.configPath} (${res.configWritten ? "written" : "kept existing"})`);
    console.log("  Tip: add '.agentgate/' to .gitignore. Bypass once with: SKIP_AGENTGATE=1 git push");
    return;
  }

  const quietProgress = parsed.format === "json" || parsed.format === "md";
  const { ledger, ledgerPath } = await runAgentGate({
    ...parsed,
    onProgress: (ev) => {
      if (quietProgress) return;
      if (ev.event === "plan") {
        console.error(
          `[agentgate] Auditing ${ev.range} (${ev.files} files, ${ev.diffChars} chars) with ${ev.taskCount} fresh reviewer(s): ${ev.tasks.join(", ")}`,
        );
      } else if (ev.event === "done") {
        const r = ev.record;
        const status = r.ok
          ? `${r.findings.length} finding(s) in ${(r.durationMs / 1000).toFixed(1)}s`
          : `ERROR: ${r.error}`;
        console.error(`  -> ${r.reviewer}/${r.lens}: ${status}`);
      }
    },
  });

  if (parsed.format === "json") {
    console.log(JSON.stringify({ ...ledger, ledger_path: ledgerPath }, null, 2));
  } else if (parsed.format === "md") {
    console.log(formatMarkdown(ledger, ledgerPath));
  } else {
    console.log(formatText(ledger, ledgerPath));
  }

  process.exitCode = ledger.exit_code;
}

main().catch((err) => {
  console.error(`[agentgate] Error: ${err.message}`);
  process.exitCode = 3;
});
