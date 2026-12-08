# Build log — Next-Token Visualizer

Running log for the As6 report: process artefacts, AI-collaboration decision moments, QA results and scope changes. Entries are dated and only record what actually happened.

---

## Artefacts

| # | File | What it shows |
|---|------|---------------|
| _(added as they are produced)_ | | |

---

## Entries

### 2026-12-07 — Stage 1 plan

**Scope change from the proposal (As5).** The proposal had the local llama-server model in Week 3 as core scope. It is now a stretch goal (Stage 2), and hosted API models are optional (Stage 3).
- *Why:* As6 is due within a week, and 40/100 marks are for a polished, complete deliverable. The in-browser GPT-2 column is the part every visitor can actually use, since visitors to the hosted site won't have a llama-server running on their own `localhost`. Polishing that one column beats shipping three rough ones.

**Decision moment: request flow (deviation from the original spec).**
- *Original spec (CLAUDE.md):* debounce each keystroke by ~150 ms, then send `{reqId, text}`; drop replies older than the latest reqId.
- *AI proposal during planning:* replace the fixed debounce with **coalescing**: at most one request in flight per provider; when the reply comes back, send only the latest text if it changed. Keep the reqId check.
- *Reasoning:* most keystrokes inside a word reuse cached logits (the context doesn't change while you type `m → mo → mom`), so the worker answers in a few ms. A fixed 150 ms debounce would add lag to every one of those for no benefit. Coalescing never queues stale work and adapts to the actual model speed.
- *Outcome:* Ali chose coalescing.

**Tooling decisions.** Unit tests use Node's built-in `node:test` with native TypeScript type-stripping (no new dependencies). Python verification uses a gitignored venv at `scripts/verify/.venv`.

### 2026-12-07 — M1: pipeline working, verification, and the q8 problem

**Decision moment: the partial-word split rule.** The spec splits the typed text with `/\s*\S*$/`. While writing the unit tests, the AI pointed out two cases where that can never match a GPT-2 token: `"Hello\nW"` (partial `"\nW"`) and `"Hello,wor"` (partial `",wor"`). GPT-2's pre-tokenizer never merges a newline or punctuation with the letters after it. Those cases would always fall back to the unfiltered view. *Done instead:* split on GPT-2's own pre-tokenizer pattern: a contraction, or an optional single space plus a run of letters, a run of digits or a run of other symbols. The four examples in the spec behave identically; `"Hello\nW"` now completes to "We" and `"Hello,wor"` to "world" (checked in the browser). Covered by 15 `splitContext` unit tests.

**Spec assumption that was wrong: the q8 file name.** CLAUDE.md assumed `dtype: 'q8'` loads the ~130 MB Xenova/gpt2 weights. In transformers.js 4.3.2 that requests `onnx/model_quantized.onnx`, which 404s: the repo only has the legacy name `onnx/decoder_model_merged_quantized.onnx`. Fixed by passing `model_file_name` explicitly (`src/model/variants.ts`).

**QA: Python vs. transformers.js (`npm run verify`).** 13 prompts (empty, short, long, punctuation, numbers, newlines, a non-ASCII word, the 180-token "unicorn" paragraph). Reference: PyTorch fp32 via HF `transformers`. Compared: the app's own code path (`gpt2Runtime.lastLogits` → `math.softmax` → `math.topK`) in Node.

| weights | size | top-1 = PyTorch | top-20 set overlap | exact rank | worst \|Δp\| |
|---|---|---|---|---|---|
| fp32 | 501 MB | 13/13 | 100% | 100% | 3.8e-6 ✅ (tolerance 1e-4) |
| fp16 | 251 MB | 13/13 | 99.2% | 78.5% | 5.5e-3 |
| q8 (`decoder_model_merged_quantized`) | 128 MB | 8/13 | 78.5% | 13.5% | 1.3e-1 |
| int8 / uint8 (`model_*`) | 281 MB | 9/13, 8/13 | ~80% | ~14% | 1.1e-1, 3.5e-1 |

- fp32 matches PyTorch to about 4e-6 on every prompt with identical rankings, so tokenization, the BOS handling for empty text, the last-position slice and the softmax are all correct.
- Input token ids were identical to Python's for all prompts.

**Decision moment: rejecting the planned q8 default.** The plan (and CLAUDE.md) said to ship q8 for its ~130 MB download. Verification showed it changes GPT-2's #1 choice on 5 of 13 prompts. For example, "Once upon a" → `␣visit` instead of `␣time` (Δp = 0.13), and "The capital of France is" → `␣now` instead of `␣the`. The 8-bit files most likely quantize the tied embedding / output matrix, which perturbs every logit directly. The app's whole claim is "real numbers from a real model", so q8 can't be the default. *Done instead:* **fp16 by default** (251 MB). It matches PyTorch's #1 on all 13 prompts, with max |Δp| = 0.0055. Checked in the browser on WASM: ␣time 17.9% (PyTorch 17.7%), ␣the 8.6% (8.5%), ␣inform 20.9% (20.9%). *Cost:* twice the download, and forward passes of about 100 ms on short prompts and about 315 ms on a 180-token prompt (q8: about 45 ms). Coalescing hides most of it, and in-word keystrokes still hit the cache (~2 ms). The other variants stay available via `?weights=q8|int8|uint8|fp32` for comparison.

**Performance (Chrome, M-series Mac, WASM).** Cache hit (typing inside a word, moving a slider): 1–3 ms. A word boundary needs 2 forward passes (the context, then the full text).
