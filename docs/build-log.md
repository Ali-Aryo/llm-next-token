# Build log — Next-Token Visualizer

Running log for the As6 report: process artefacts, AI-collaboration decision moments, QA results and scope changes. Entries are dated and only record what actually happened.

---

## Artefacts

| # | File | What it shows |
|---|------|---------------|
| A1 | [`verify-2026-12-07.txt`](artefacts/verify-2026-12-07.txt) | QA: the app's pipeline vs. PyTorch on 13 prompts. fp32 matches to 3.8e-6 with identical top-20 rankings; fp16 matches top-1 on 13/13; q8 changes the top-1 on 5/13. |
| A2 | [`weights-q8-once-upon-a.jpg`](artefacts/weights-q8-once-upon-a.jpg) vs. [`weights-fp16-once-upon-a.jpg`](artefacts/weights-fp16-once-upon-a.jpg) | Decision moment, side by side: "Once upon a" with the planned 8-bit weights (␣visit 8.9% first, ␣time 1.0% at #6) vs. fp16 (␣time 17.9%, PyTorch 17.7%). The reason the q8 default was rejected. |
| A3 | [`reshuffle-1-m.jpg`](artefacts/reshuffle-1-m.jpg) → [`-2-mu`](artefacts/reshuffle-2-mu.jpg) → [`-3-mus`](artefacts/reshuffle-3-mus.jpg) | The partial-word rule: "…play with her m / mu / mus" → ␣mother 32% → ␣mum 37% → ␣music 35%, with the top-p line moving up as the options narrow. |
| A4 | [`token-strip-unbelievable.jpg`](artefacts/token-strip-unbelievable.jpg) | Tokenization: "unbelievable" is one token with a leading space but four without (un·bel·iev·able, see entry below); "Antidisestablishmentarianism" → 5 pieces; 🎉 → three byte fragments ␣⟨F0 9F⟩ ⟨8E⟩ ⟨89⟩. |
| A5 | [`verify-local-Qwen2.5-3B-2026-12-08.txt`](artefacts/verify-local-Qwen2.5-3B-2026-12-08.txt) | QA for the local column: Qwen2.5-3B (Q4_K_M) via llama-server on the 13 verify prompts. Sorted top-N with Σp ≤ 1, `/tokenize` round-trips on 13/13, returned probabilities identical at T = 1 and T = 0.3 (raw), ~12–25 ms per call. |
| A6 | [`compare-capital-of-france.jpg`](artefacts/compare-capital-of-france.jpg) | Compare mode with three models on "The capital of France is": GPT-2 ␣the 8.6% (␣Paris 3.2% at #5) vs. Qwen2.5-3B ␣Paris 50.7% vs. Qwen2.5-7B ␣Paris 43.9%. Both Qwens also rank runs of underscores (fill-in-the-blank quiz text) near the top. |
| A7 | [`compare-token-strips-unbelievable.jpg`](artefacts/compare-token-strips-unbelievable.jpg) | Same word, different tokenizers: GPT-2 splits "unbelievable" into un · bel · iev · able (4), both Qwens into un · belie · vable (3). No column can finish the word from its own list, and each says so instead of inventing numbers. |
| A8 | [`temperature-estimate-2026-12-08.txt`](artefacts/temperature-estimate-2026-12-08.txt) | Decision moment: three ways to estimate temperature from a top-100 list, scored against GPT-2's exact softmax. The first version ("holdRest") is 26 points off (median) at T = 0.3; the one shipped is exact at T = 1 and within 1.8 points (median) at every T. |
| A9 | [`verify-local-Qwen2.5-7B-2026-12-08.txt`](artefacts/verify-local-Qwen2.5-7B-2026-12-08.txt) | QA for the 7B (Q4_K_M): same checks as A5. Round-trips 13/13, raw probabilities (identical at T = 1 and T = 0.3), median 23 ms per call warm. |
| A10 | [`verify-local-gemma-3-4b-pt-2026-12-08.txt`](artefacts/verify-local-gemma-3-4b-pt-2026-12-08.txt) | QA for Gemma 3 4B base (Q4_K_M): round-trips 13/13, raw probabilities, median 19 ms per call warm. Vocab 262,144. |
| A11 | [`ui-before-2026-12-08.jpg`](artefacts/ui-before-2026-12-08.jpg) → [`ui-after-playground.jpg`](artefacts/ui-after-playground.jpg) ([light](artefacts/ui-after-playground-light.jpg)) | UI makeover before/after: the Stage 1 single page vs. the new Playground tab (sticky header with tabs and status, editor well with "Ghost pick", ranked bars). Same pipeline, same numbers style; only the presentation changed. |
| A12 | [`ui-after-how-it-works.jpg`](artefacts/ui-after-how-it-works.jpg), [`ui-after-compare-capital-of-france.jpg`](artefacts/ui-after-compare-capital-of-france.jpg) | The How It Works tab, all five demos running on live GPT-2 (🎉 as three byte tokens, "Once upon a time" + ",", "mus" → ␣music 82%, T = 0.3 with the top-p line under ␣time 92%), and compare mode in the new layout (GPT-2 ␣the 8.6% vs. Qwen2.5 3B / 7B ␣Paris 50.7% / 43.9%, matching A6). |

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

### 2026-12-07 — M2: the UI

- **Ghost text without flicker.** The ghost only renders when the result's `text` equals what is in the editor right now, so a late reply for older text can never show a wrong suggestion. Combined with coalescing, there was no flicker to fix. *Honest note for the report:* the planned "flicker before/after the request-ID fix" artefact doesn't exist, because the bug was designed out before it happened.
- **Editor:** a transparent textarea over an in-flow mirror div. The mirror sets the height (it grows with the text), so there is no internal scrolling to keep in sync. Tab only captures focus when a ghost is visible, so keyboard users can still Tab out.
- **Bars:** rows are keyed by token id and positioned with `translateY(rank × 34px)`, so they glide to their new rank instead of jumping. Rows outside the top-p nucleus are faded, and a dashed line marks the cut-off. Byte-fragment tokens (e.g. the pieces of 🎉: `␣⟨F0 9F⟩ ⟨8E⟩ ⟨89⟩`) can't be inserted and have an explanatory tooltip.
- **Model selector:** deferred to Stage 2. With one model, a one-option dropdown is UI noise; a status pill shows the model instead.
- **Checked in the browser:** "I love my m → mu → mus" reshuffles ␣mom 23% → ␣music 57% → ␣music 82%. Tab accepts, a click inserts, temperature 0.3 sharpens instantly from cache (2 ms), the top-p line moves, and a fallback (`"I saw a xyzq"`) is explained. Checked in dark mode, in light mode and at 375 px width with no horizontal scroll.

### 2026-12-07 — M3: artefacts, README, deploy config

- Captured artefacts A2–A4 from the running app (Chrome, 1280×800).
- **Finding for the explainer:** " unbelievable" (with a leading space) is a *single* GPT-2 token, but "unbelievable" at the very start of the text is four (un · bel · iev · able). The same word tokenizes differently depending on the space before it, which is a nice concrete example of why "tokens ≠ words".
- **q8 in the browser is worse than in Node:** "Once upon a" → ␣visit 8.9% / ␣time 1.0% on WASM, vs. ␣visit 12.7% on Node's native CPU backend. The quantized kernels differ between backends, which is one more reason not to trust the 8-bit file.
- `vite build` copies onnxruntime-web's WASM (26.9 MB, 6.8 MB gzipped) into `dist/`, so Netlify serves it from the same origin. The model weights still come from the Hugging Face CDN.
- Added `netlify.toml` (build `npm run build`, publish `dist`, long cache headers for hashed assets). Not deployed yet: waiting for Ali's go-ahead.
- Production build (`npm run preview`) checked on a cold cache: worker and WASM load from `/assets`, the model downloads (~250 MB, about 20 s here), and predictions work. Safari/Firefox and the deployed site are still to check.

### 2026-12-08 — Stage 2 plan and M4: local model provider core

**Scope settled.** Stage 2 (local models via llama-server) started after Stage 1 was complete and verified, as planned on 2026-12-07; it stays a stretch goal behind the deployed GPT-2 column.

**Decisions (Ali).**
- *Model size cap:* Ali capped local models at **7B** and asked that other people can run their own model on Mac or Windows. *Done:* **Qwen2.5-3B base** (1.9 GB at Q4_K_M, fine on 8 GB laptops) is the recommended model in the setup guide; Ali's demo adds **Qwen2.5-7B base** on his M5 Pro. Both share one tokenizer, so 3B vs 7B shows the effect of size alone, and GPT-2 vs Qwen shows the effect of a different tokenizer. Repos: `mradermacher/Qwen2.5-3B-GGUF` / `-7B-GGUF` (ungated, `base_model` = `Qwen/Qwen2.5-3B` / `7B`, not instruct).
- *Layout:* Ali chose a **compare mode** (editor full width, one column per model) over tabs, and a **selectable ghost-text source** with GPT-2 as the default.
- *Setup:* one command on every OS, `llama-server -hf <repo>:Q4_K_M --port 8080 -c 2048` (install with `brew` on macOS, `winget` on Windows). One model per server/port; llama-server's multi-model router mode was skipped to keep instructions simple.

**Decision moment: N = 100, not 20 (deviation from the spec).** The spec asks llama-server for the top 20 (`n_probs: 20`). The AI proposed requesting 100 and showing 20, because the partial-word filter and the temperature estimate can only use what the server returns. Measured on Qwen2.5-3B: median 12 ms for N = 100 vs. 12 ms for N = 20 (warm), so the wider search is free.

**Findings from the live server (llama.cpp build b12977), each now handled in code.**
- *Raw probabilities confirmed.* The `top_logprobs` list is identical at request temperature 1 and 0.3 (max |Δp| = 0), so the app's own temperature is the only one applied. For local columns it is an *estimate*: p^(1/T) renormalised over the top 100, holding the probability outside the top 100 fixed, so it is exact at T = 1 and continuous around it. *(Replaced in M6: measured, this version was badly off at low T. See the M6 entry.)*
- *Empty text.* Qwen adds no start-of-text token, so an empty prompt evaluates nothing and returns no probabilities. *Fix:* retry with the model's own `bos_token` from `/props` (`<|endoftext|>`), the same idea as GPT-2's empty context. Qwen's prediction from nothing is "Human" 39.5%, then "import" and "#": its training data starts many documents with chat transcripts and code.
- *Text longer than the context.* With `-c 2048` the server rejects long prompts (`exceed_context_size_error`, reporting `n_ctx`). *Fix:* tokenize and send the last `n_ctx − 8` token ids, like GPT-2 keeping its last 1024 tokens. After the first overflow, longer contexts skip the failing request (7 → 3 server calls per keystroke).
- *Model names.* `/v1/models` reports the `-hf` alias (`mradermacher/Qwen2.5-3B-GGUF:Q4_K_M`); the UI shows "Qwen2.5-3B · Q4_K_M".
- *CORS.* The server echoes the request's `Origin` in `Access-Control-Allow-Origin`, so a hosted page can call it without extra flags.
- *Run-to-run drift.* Repeated runs differ by up to about 0.1 percentage points (e.g. Σtop-100 for "I love my": 57.8% vs. 57.7%), likely from batching across the server's 4 slots. Far below anything visible in the bars.

**Limitations found (to state in the UI).**
- *Mid-word search is limited to the top 100.* At the very start of the text, "Onc" and "unbeliev" find no match in Qwen's top 100 (its start-of-text guesses are chat- and code-like), so the column falls back to the next token after the full text, labelled, instead of inventing numbers.
- *The partial-word split follows GPT-2's pre-tokenizer.* Qwen splits digits and the space before them into separate tokens, so "1, 2, 3, 4, 5" (partial `␣5`) has no matching token and falls back. Same honest fallback.
- Tokenizers really differ: Qwen splits "unbelievable" as un · belie · vable (GPT-2: un · bel · iev · able), and keeps ␣🙂 as one token, while GPT-2 splits emoji such as 🎉 into byte fragments (A4).

**Browser access (researched for the UI design).** Chrome 142+ asks for Local Network Access permission when a public site calls `localhost` (Chrome 145 splits it into a `loopback-network` permission) and recommends triggering such requests from a user gesture. Safari has historically treated `http://localhost` as mixed content on HTTPS pages (WebKit bugs 171934, 279249). *Design:* nothing calls localhost on page load; a **Connect** button makes the first request. Safari behaviour is still to test on the deployed site.

**QA.** 67 unit tests pass (`npm test`), including parsers checked against real captured `/completion` and `/tokenize` responses and the legacy `probs` format. `npm run verify:local` → artefact A5.


### 2026-12-08 — M5: compare mode UI

**Built.**
- **Compare mode.** It turns on as soon as one local server is added: the editor goes full width and each model gets its own column (name, where it runs, status, bars, its own token strip). With no local server, the layout is exactly Stage 1's.
- **"Compare with a model on your laptop" panel.** It has a server-address field with a Connect button, the list of servers with their status, and a setup guide with macOS / Windows / Linux tabs and copy buttons.
- **"Ghost text from" setting.** Only shown when a local model is connected. GPT-2 is the default; if the chosen server drops, the ghost falls back to GPT-2.
- **Explainer card 5** ("Different models, different tokens") and a limitations entry for local models: top 100 only, estimated temperature, 4-bit compression.
- **State lives outside React.** Local-server state is a small store read through `useSyncExternalStore` (`src/model/localModels.ts`), so App can read every column for the ghost and click-to-insert. Each server has its own client and coalescer; health is polled every 10 s.
- **Local network access.** Saved servers reconnect on page load only if that can't trigger Chrome's local-network permission prompt: the page is on localhost, or permission is already granted, or the browser has no such permission. Otherwise they wait for a Connect click.

**Checked in the browser (dev server, Chrome engine, live Qwen2.5-3B).**
- *"Once upon a":* GPT-2 ␣time 17.9% vs. Qwen2.5-3B ␣time 96.7%. Qwen's top-p 0.9 line sits right under row 1.
- *"unbelievable":* the token strips differ: GPT-2 un | bel | iev | able, Qwen un | belie | vable. Both columns explain their fallback ("None of Qwen2.5-3B's top 100 guesses start with…").
- *"The capital of France is P":* both columns finish the word as ␣Paris. After deleting " P", switching the ghost source changes the suggestion from " the" (GPT-2) to " Paris" (Qwen), and the hint names the source.
- *Server down and back.* A second, temporary server was started on port 8082 so Ali's server didn't need touching. After it was killed, its column showed "Can't reach" with the checklist in 7.5 s, while GPT-2 and the 8080 column kept working. After a restart it reconnected by itself in 4.5 s and predicted the current text.
- *Layout:* light and dark at 1280 px (three columns), and 375 px dark with no horizontal scroll. The no-local-model layout is unchanged from Stage 1.

**Found while testing, and fixed.**
- *Blank token labels.* Qwen's token #4102 is a non-breaking space, and it rendered as an empty row. Labels now show it as ⍽ (with a tooltip), other invisible characters as ⟨U+XXXX⟩, and a lone carriage return as ␍. This also applies to GPT-2's labels.
- *Two servers with the same model* gave two identical "Qwen2.5-3B" headers (and duplicate DOM ids). Columns now show the port ("on your laptop · port 8082 · Q4_K_M") and use unique ids. The Remove buttons name the address for screen readers.
- *The address field* kept suggesting `:8081` after every server was removed. It now suggests the first free port from 8080.

**Not yet verified (honest list).**
- Chrome's local-network permission prompt, and the "Connect"/idle path for saved servers. Both only happen on a non-localhost page, so they need the deployed site.
- Safari and Firefox.
- The Windows and Linux setup steps. The guide says so.
- A hung (rather than dead) server. Columns not blocking each other comes from the design (one coalescer per server, a 30 s timeout), not from a test with an artificially slow server.

**Follow-up (Ali's feedback): the port must match.** Ali pointed out that the server address has to match the `--port` in the serve command (`--port 8081` → `localhost:8081`), and the UI didn't make that link. *Done:* the setup guide's commands now follow the port typed in the Server address field (type `localhost:9000` and step 2 becomes `--port 9000`, with the 7B command on the next port). A hint under the field and a note in step 2 say the two must match.

### 2026-12-08 — M6: docs, temperature check, 7B

**README.** New "Run a local model" section (the in-app guide links to its `#run-a-local-model` anchor): install per OS, the one-line `llama-server` command, Connect (with the port-must-match note), the 7B command, notes on privacy and Safari, and "How exact is a local column?". Also updated: How it works, commands, limitations, project layout and credits.

**Decision moment: the AI's first temperature estimate was wrong (found by measuring it).** Local servers only report their top 100, so temperature has to be estimated. The M4 version (proposed and written by the AI) applied p^(1/T) to the top 100 and held the probability of everything outside it fixed. While building the planned accuracy artefact, the AI scored it against the exact answer, using GPT-2, where the full softmax is known: the same top-100 cut, estimated vs. exact, on the 13 verify prompts (`npm run verify:temperature`, A8).
- *Result:* median 26 percentage points off at T = 0.3, worst case 46. At low T the probability outside the top 100 really shrinks towards 0, but the estimate kept it fixed, so the bars were squashed down exactly where the slider is most dramatic.
- *Alternatives measured:* renormalising over the top 100 only (good at low T, but 5.3 points off at T = 1, where 39% of the probability sits outside the top 100), and modelling the unseen rest as (1 − Σp)/p₁₀₀ tokens, each as likely as the 100th.
- *Shipped:* the last one. It is exact at T = 1, within 1.8 points (median) at every temperature, and 13.4 points at worst (T = 1.5 on "1, 2, 3, 4,"). The explainer and README now give these numbers instead of saying "approximate".
- *Why it matters for the report:* the first version passed its unit tests (they tested properties like "keeps the covered mass", not accuracy). Only comparing against a known exact answer showed it was wrong; the tests now check behaviour that matches the exact case.

**The 7B (Ali's demo model).** `mradermacher/Qwen2.5-7B-GGUF:Q4_K_M` (4.7 GB download) on port 8081, next to the 3B on 8080. `npm run verify:local` (A9): all checks pass; median 23 ms per call warm vs. ~12 ms for the 3B, still far below GPT-2's ~100 ms in the browser. Selected prompts, top-1 across the three models:

| Prompt | GPT-2 (fp16) | Qwen2.5-3B | Qwen2.5-7B |
|---|---|---|---|
| "Once upon a" | ␣time 17.9% | ␣time 96.7% | ␣time 99.2% |
| "The capital of France is" | ␣the 8.6% | ␣Paris 50.7% | ␣Paris 43.9% |

Bigger is not simply "more confident": the 7B is *less* sure of Paris than the 3B and spreads more probability over quiz-style blanks (A6). Checked in the dev server with all three columns live (A6, A7); 3 columns fit side by side at 1400 px.

### 2026-12-08 — Gemma 3 4B as a third local model

**Request (Ali).** Add a non-Qwen model to the setup guide, under the 7B.

**Choice.** Gemma 4 exists, but its smallest base model with an ungated GGUF ("E4B") has 7.5B raw parameters, over Ali's 7B cap, so the guide uses **Gemma 3 4B base**: `mradermacher/gemma-3-4b-pt-GGUF:Q4_K_M` (ungated, `base_model` = `google/gemma-3-4b-pt`, 3.9B parameters, 2.5 GB). Google's own repo is gated behind a licence click; this re-upload is not. `--no-mmproj` is in the command because `-hf` otherwise also downloads Gemma's image-reading add-on, which the app doesn't use.

**Checked live (port 8083, next to Qwen2.5-3B).** No code changes were needed for the model itself: the name, the vocab size (262,144) and the start token (`<bos>`) all come from the server. "unbelievable" splits a third way, un · bel · ievable (Qwen: un · belie · vable; GPT-2: un · bel · iev · able). Column title is the raw repo name, "gemma-3-4b-pt", left for the UI pass.

**Bug in the verify script, found on Gemma.** `verify:local` flagged Gemma as "not raw": its probabilities differed by 1.3e-4 between T = 1 and T = 0.3. Requests repeated at the *same* T = 1 differed by 2.0e-4 depending only on what was in the server's prompt cache, and with the cache off T = 1 and T = 0.3 were identical. So the check was measuring cache noise. *Fix:* the temperature probe now runs both requests one after the other with `cache_prompt: false` and compares by token id. Gemma and Qwen2.5-3B both pass with max |Δp| = 0. (The app keeps the prompt cache on; differences of 1e-4 are invisible in the bars.)


### 2026-12-08 — Ghost-source dropdown closing on its own

**Reported (Ali).** The "Ghost text from" dropdown opened and closed again straight away on click.

**Investigated.** It couldn't be reproduced in the in-app preview browser: after a real click the select kept focus, and a page-wide mutation and position log showed nothing re-rendering, moving or being replaced for 25 s (the 10 s health polls change nothing in the DOM when the status is unchanged). So the app wasn't closing it; the native popup was. Native `<select>` popups are known to misbehave in some embedded browsers and close when the page under them moves.

**Fixed by design, not by patching.** The `<select>` is now a row of radio buttons styled as pills ("GPT-2 · Qwen2.5-3B · Qwen2.5-7B"): no popup to close, every option visible at once, one click instead of two. It is still one keyboard stop with arrow-key selection and a visible focus ring, and it greys out when ghost text is off. Checked in the preview with Qwen2.5-3B and -7B connected (click, arrow keys, hint names the chosen model, light and dark).

### 2026-12-08 — Stage 3 feasibility: OpenRouter can't give raw next-token odds

**Question (Ali).** Could the ~$1.50 left on an OpenRouter key (or a free Gemini key) power Stage 3's "Compare with a big model" button?

**Research (public model lists, no key).** OpenRouter has no base models: all 168 models that advertise logprobs are chat-tuned, and the 5 free ones are tiny or a random router. For each model, only some providers return logprobs (Llama 3.3 70B: AkashML, Parasail, Cloudflare, CoreWeave yes; DeepInfra, Groq, Bedrock no). Gemini returns up to 20 logprobs on its free tier but has no raw-completion endpoint (every request is a chat turn) and closed weights, so it was ruled out on paper.

**Test with Ali's key (Llama 3.3 70B Instruct, ~10 requests, about $0.0001 in total).**
- *Raw `/completions` with `logprobs`:* every provider failed. Parasail and CoreWeave returned 400 because OpenRouter forwards the request **without the `prompt` field** ("Either prompt or prompt_embeds must be provided"). AkashML and Cloudflare answered but returned `logprobs: null`.
- *The prompt is not raw anyway.* "Once upon a" (3 tokens) was billed as 38 prompt tokens: OpenRouter wrapped it in Llama's chat template, and the model replied "time" / "The" / "It" like an assistant, not a continuation. Mistral Nemo on Io Net: 6 prompt tokens (its `[INST]` template), reply "Time".
- *The chat endpoint does return logprobs:* real top-20 values ("time" 86.7%, "..." 13.3%, then −9.5 to −13.4 in log space), but they're the odds for the **first token of the assistant's reply**, not the next token of the user's text. Note "time" without a leading space: it starts a new message.

**Outcome.** The Stage 3 plan as written (raw completions + logprobs via OpenRouter) doesn't work with OpenRouter today; it's not a tolerance problem, the endpoint can't do it. Options left: show a chat model's *reply* odds (honest, but a different lesson), use a provider with true raw completions and logprobs directly (not tested), or drop Stage 3.

**Decision (Ali): Stage 3 is dropped.** A chat-only model can't follow live typing, which is the point of the app, so a reply-odds column would add a different lesson rather than a bigger version of this one. The three local models (Qwen2.5-3B, Qwen2.5-7B, Gemma 3 4B) next to GPT-2 already show a bigger, newer model doing the same next-token prediction. Scope change from the proposal: API models were optional (Stage 3) and are now out.

### 2026-12-08 — UI makeover plan and U1: the new shell

**Input (Ali).** A reference HTML page (kept out of the repo) with the layout, colours and How It Works demos Ali liked: a slate dark theme with a dot grid, sky blue for the model's numbers and emerald for top-p, Playground / How It Works tabs, and a slide-over drawer for the optional local models.

**What the plan kept and what it rejected.**
- *Kept:* the palette, type (Mulish / Instrument Sans / Spline Sans Mono), the tabbed shell, the drawer, and the Playground's 5/12 input pane next to a 7/12 bars pane.
- *Rejected: the reference's numbers.* Its demos were mock-ups with hardcoded data: a made-up probability table, made-up "I love my m / mu / mus" percentages, and token chips that simply cut the text every 4 characters. That breaks the project's one rule (every number shown comes from the model), so the plan wires each How It Works demo to the real GPT-2 worker instead (milestone U3).
- *Rejected: Tailwind from a CDN and an icon font.* The design values became CSS custom properties in the existing stylesheet, plus five inline SVG icons: no new dependencies.
- *Kept from the current app, though the reference dropped them:* the token strip, compare columns, loading bar, timings, the "Finishing the word…" label, byte tokens and the limitations.

**Decisions (Ali took the proposed defaults).** Automatic light/dark, with dark as the primary design. Fonts self-hosted (`public/fonts/`, 96 KB, SIL OFL licence alongside), so there are no third-party requests. In compare mode the editor and controls become a band across the top, with the model columns at full width below (three columns at 7/12 width would be about 230 px each). The How It Works sandbox gets its own sliders.

**U1 built.** The design values use `light-dark()` (one list for both themes, and `data-theme` can force either one later). A sticky header holds the brand, tabs and status pill; the tabs follow the ARIA pattern (arrow keys, Home/End) and live in the URL hash (`#how-it-works`, so Back works and the page can be linked to). The local-models panel and setup guide moved into a native `<dialog>` drawer. The Playground uses the two-pane layout, and switches to the band layout in compare mode. How It Works shows the existing explainer for now (it gets rebuilt in U3).

**QA (in-app browser, Qwen2.5-3B on :8080).** Build, lint and 71/71 tests pass. Fonts load (all three report `loaded`). Checked: solo and compare layouts at 1280 px, compare at 900 px, phone width at 375 px with no horizontal scroll, light and dark. The drawer opens with focus inside, closes on Esc and on a backdrop click, returns focus to its button, and connecting a server from it adds the column. Tab arrow keys and Back/Forward work, and text typed in the editor survives a tab switch.
- *Fixed during QA:* at 375 px the sticky header took 223 px of the screen. Below 720 px it now scrolls away, drops the tagline and shortens the pill to "GPT-2 running" (151 px tall).
- *Fixed during QA:* at 900 px compare mode stacked the editor and controls, pushing the columns below the fold. The band layout now starts at 768 px.

### 2026-12-08 — U2: Playground restyle

- **Editor:** the text box now sits in a well with a footer line: "Ghost pick: ␣time" (the suggestion shown as a token, so a leading space is visible), plus the Tab / Esc / click hints. The try-pill matching the current text is highlighted.
- **Bars:** each row is a bordered button with a rounded track. Percentages are in the mono font and in sky blue while inside top-p. The top-p line is emerald, sits in the gap between rows, and has a pill label. Rows outside top-p fade.
- **Controls:** each value is shown in its own slider's colour (sky for temperature, emerald for top-p), and the ghost-text switch is a label-left / switch-right row.
- **Friendly model names** for local columns (`src/model/modelNames.ts`, 3 new tests): "gemma-3-4b-pt" → "Gemma 3 4B", "Qwen2.5-3B" → "Qwen2.5 3B". Chat-tuned builds get "(chat)" added, since chat tuning skews the raw odds. Names it doesn't recognise pass through unchanged.

**QA.** Build and lint pass; 74/74 tests. Checked with full-resolution headless-Chrome screenshots at 1440 px: solo dark, solo light, and compare with Qwen2.5 3B + 7B live. *Fixed:* in light mode the bar track (`--bg`) was nearly the same colour as the row, so the track has its own token now.

### 2026-12-08 — U3: How It Works on the live model

**Why the client changed first.** `Gpt2Client` coalesced *all* requests into one pending slot. A demo card asking GPT-2 something would have silently replaced the Playground's latest request, which is exactly the stale-result bug the coalescing was built to avoid. So the client now has **lanes** (`src/model/lanes.ts`, 3 new tests): one pending slot per lane (the editor and each card), still one request in flight, and the editor always served first. Replies are matched to lanes by request id, and stale replies are dropped per lane. The worker gained a `tokenize` message (no forward pass) for the tokenizer card.

**The five cards (all live GPT-2 except the vocabulary sizes, which are facts about each model):**
1. *Tokenization:* type a word or pick unbelievable / tokenization / Saskatchewan / 🎉, with a "space in front" toggle. Shows un·bel·iev·able (4) vs ␣unbelievable (1), and the emoji as three byte fragments.
2. *Scoring:* top 5 after "Once upon a", plus how much the other 50,252 tokens share. "Add ␣time and ask again" appends the #1 token and re-predicts: the whole "one token at a time" loop, one click per step.
3. *Filtering:* "I love my m / mu / mus" → ␣mom 23% → ␣music 57% → ␣music 82%, with the pre-rescaling share (5% → 0.5%).
4. *Temperature and top-p:* its own sliders, top 8, and bar length = share of 100%, so the bars visibly change (T = 0.3: ␣time 92%; T = 2: nothing above 1%). The emerald cut-off line moves with top-p.
5. *Vocabularies:* GPT-2 50,257 / Qwen2.5 3B 151,936 / Gemma 3 4B 262,144, from the tokenizer and from llama-server (artefacts A5, A10).

Plus the limitations card, a "See how it works" link under the Playground editor, and a "Try it in the Playground" button. The old static explainer is gone; its text became the card intros.

**Checked against the reference script first.** Before writing the card text I ran the same GPT-2 code in Node to confirm the claims: "unbelievable" → un | bel | iev | able, " unbelievable" → one token, and "I love my m" → ␣mom, ␣mother, ␣music, ␣man, ␣money. The browser shows slightly different percentages from that Node run (23.1% vs 24.0% for ␣mom: the WASM and CPU fp16 kernels differ). The text names no percentages, so it holds either way.

**QA.** Build and lint pass; 77/77 tests. Headless-Chrome screenshots at 1440 px and 375 px (no horizontal scroll). Clicked through the cards in a script: picked 🎉, stepped to "mus", pressed "Add … and ask again", and set the sandbox temperature to 0.3. Afterwards the Playground editor still read "Once upon a", so the lanes keep the cards' requests apart from the editor. *Fixed:* the top-p label overlapped its own dashed line, and "small" link buttons ("Clear", "Start over") rendered at body size because `font: inherit` overrode `.small`.

### 2026-12-08 — U4: polish and QA

- **Theme button** in the header cycles System → Light → Dark (icon and label show the current one). The choice is saved in `localStorage` and applied by a tiny inline script in `index.html` before first paint, so a forced theme never flashes the other one. With storage blocked it falls back to the system theme.
- **Contrast audit.** I computed WCAG ratios for every text/background token pair in both themes instead of eyeballing them. Dark passed everything. Light failed two: ghost text on the editor background (2.7:1, now 3.7:1) and faded bars past the top-p line on their track (1.2:1, now 2.0:1). Text pairs are all ≥ 4.5:1.
- **Accessibility already in place from U1–U3, re-checked:** ARIA tabs with arrow/Home/End, the `<dialog>` drawer (focus trap, Esc), labelled sliders, `aria-pressed` on the step and example chips, `prefers-reduced-motion` turns off the bar animations, and no horizontal scroll at 375 px on either tab.
- **README** updated: new hero screenshot (A11), How It Works and theme bullets, the lane explanation in "No stale ghosts", "Local models" button in the connect steps, layout list, font credits.
- **Numbers re-checked in the new UI.** Compare mode on "The capital of France is" gives exactly the A6 values (GPT-2 ␣the 8.6%, Qwen2.5 3B ␣Paris 50.7%, 7B 43.9%), so the makeover changed no data path.

**Process note for the report.** The reference HTML Ali supplied had a convincing layout but filled its charts with made-up percentages. I kept the layout and colours and rejected the numbers: every demo card is wired to the live model, and the vocabulary sizes come from the tokenizers. That cost one extra milestone (the client lanes in U3), which is the price of keeping the project's rule that nothing on screen is invented.
