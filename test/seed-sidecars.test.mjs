import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ROOT } from "./helpers.mjs";
import { scratch, write, read, existsSync, join } from "./fixtures.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/seed-sidecars.mjs", import.meta.url));

const run = (args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

/** Stand-ins for the originals: only the override keys of each report, under the names the seed scripts used. */
function originals() {
  const d = scratch();
  write(d, "llm-routing-for-coding-agents.md", "x CC BY 4.03 y CC BY-NC 4.033 z Apache 2.014 a Apache 2.017 b Apache 2.022 c\n");
  write(d, "local-model-coding-orchestration-research.md", "Terminal-Bench 2.021 Claude Opus 4.83 Claude Opus 4.86 Terminal-Bench 2.16\n");
  write(d, "strong-model-oversight-for-agents.md", "nothing to split\n");
  write(d, "Autonomous Merge Pipeline Size Limits.md", "relative to Opus 518. Terminal-Bench 2.14. Terminal-Bench 2.19. Terminal-Bench 4.016. arXiv:2610.3350927\n");
  return d;
}

const json = (p) => JSON.parse(read(p));

test("seed-sidecars.math: one math.json per seed table, entries as latex or text", () => {
  const out = scratch();
  const r = run(["--out", out, "--originals", originals()]);
  assert.equal(r.status, 0, r.stderr);
  const counts = {
    "llm-routing-for-coding-agents": 13,
    "local-model-coding-orchestration-research": 7,
    "strong-model-oversight-for-agents": 12,
    "agentic-plan-and-code-sizing": 14,
    "frontier-model-plan-review-protocol": 9,
    "two-tier-agent-planning-architecture": 60,
    "autonomous-merge-pipeline-size-limits": 16,
    "coding-agent-loop-harness-research": 7,
  };
  for (const [slug, n] of Object.entries(counts)) {
    const m = json(join(out, `${slug}.math.json`));
    assert.equal(Object.keys(m).length, n, slug);
    assert.deepEqual(Object.keys(m), Array.from({ length: n }, (_, i) => String(i + 1)), slug);
  }
  // batch 1/2 tables hold bare LaTeX
  assert.deepEqual(json(join(out, "strong-model-oversight-for-agents.math.json"))["11"], { latex: "> 85\\%" });
  // batch 3 tables hold `$...$`: the delimiters go, the body stays
  assert.deepEqual(json(join(out, "autonomous-merge-pipeline-size-limits.math.json"))["1"], { latex: "\\le 30" });
  assert.deepEqual(json(join(out, "coding-agent-loop-harness-research.math.json"))["3"], { latex: "A \\to B \\to A \\to B" });
  // an image that is prose with a formula inside is a text entry, kept literally
  assert.deepEqual(json(join(out, "autonomous-merge-pipeline-size-limits.math.json"))["3"], {
    text: "\\$0.10 Input / \\$0.50 Output ($\\le 100k$",
  });
});

test("seed-sidecars.overrides: each fusion goes to the report that holds it", () => {
  const out = scratch();
  const r = run(["--out", out, "--originals", originals()]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(json(join(out, "llm-routing-for-coding-agents.overrides.json")), {
    "CC BY 4.03 ": "CC BY 4.0[^3] ",
    "CC BY-NC 4.033 ": "CC BY-NC 4.0[^33] ",
    "Apache 2.014 ": "Apache 2.0[^14] ",
    "Apache 2.017 ": "Apache 2.0[^17] ",
    "Apache 2.022 ": "Apache 2.0[^22] ",
  });
  assert.deepEqual(json(join(out, "local-model-coding-orchestration-research.overrides.json")), {
    "Terminal-Bench 2.021 ": "Terminal-Bench 2.0[^21] ",
    "Claude Opus 4.83": "Claude Opus 4.8[^3]",
    "Claude Opus 4.86": "Claude Opus 4.8[^6]",
    "Terminal-Bench 2.16": "Terminal-Bench 2.1[^6]",
  });
  assert.deepEqual(json(join(out, "autonomous-merge-pipeline-size-limits.overrides.json")), {
    "relative to Opus 518.": "relative to Opus 5[^18].",
    "Terminal-Bench 2.14.": "Terminal-Bench 2.1[^4].",
    "Terminal-Bench 2.19.": "Terminal-Bench 2.1[^9].",
    "Terminal-Bench 4.016.": "Terminal-Bench 4.0[^16].",
    "arXiv:2610.3350927": "arXiv:2610.33509[^27]",
  });
  // no fusions, no file
  assert.equal(existsSync(join(out, "strong-model-oversight-for-agents.overrides.json")), false);
  assert.equal(existsSync(join(out, "agentic-plan-and-code-sizing.overrides.json")), false);
});

test("seed-sidecars.stale: a fusion that no original holds is an error", () => {
  const d = originals();
  write(d, "Autonomous Merge Pipeline Size Limits.md", "relative to Opus 518. Terminal-Bench 2.14.\n");
  const r = run(["--out", scratch(), "--originals", d]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("Terminal-Bench 2.19."), r.stderr);
});

test("seed-sidecars.usage: --out and --originals are required", () => {
  const r = run(["--out", scratch()]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("usage"), r.stderr);
});
