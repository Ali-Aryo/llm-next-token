# Next-Token Visualizer

**See, live as you type, how a real language model picks its next token.**

ChatGPT feels like it "writes answers". Underneath, it repeatedly does one small thing: it looks at the text so far, gives every token in its vocabulary a probability, and picks one. This app makes that loop visible with a real model (GPT-2) running entirely in your browser. Nothing is simulated: every percentage on screen comes straight from the model's output.

![The Playground: typing "She wanted to play with her m" shows GPT-2's top 20 ways to finish the word, with "␣mother" at 27.5% and "mother" as gray ghost text](docs/screenshot.jpg)

- **Ghost text:** GPT-2's #1 guess appears in gray after your cursor. Press <kbd>Tab</kbd> to accept it.
- **Live top-20 bars:** the 20 most likely next tokens out of 50,257, updated on every keystroke. Click one to insert it.
- **Mid-word predictions:** halfway through a word, the bars show only tokens that start with the letters typed, rescaled to 100%. Watch them reshuffle as you type `m → mu → mus`.
- **Token strip:** your text as GPT-2 sees it, split into coloured tokens (hover for the ID).
- **Temperature and top-p:** see how the sampling knobs chatbots use reshape the distribution.
- **How It Works tab:** five small hands-on demos (tokens, scoring one token at a time, finishing a word, temperature and top-p, vocabulary sizes), all running on the same live GPT-2, plus the honest limitations.
- **Light and dark:** follows your system, or pick one with the theme button.
- **Compare with a bigger model (optional):** run an open model such as Qwen2.5-3B on your own laptop with [llama.cpp](https://github.com/ggml-org/llama.cpp) and watch it predict side by side with GPT-2, each with its own tokens. [Set it up in about 5 minutes.](#run-a-local-model)

Built for IAT 111 (SFU, Fall 2026) as a teaching tool for people who use chatbots but have never seen inside one.

## How it works

```
editor ── text ──► Web Worker   (one request in flight; the newest text wins)
                     tokenize ─► GPT-2 forward pass ─► logits[50,257]   (cached per context)
                     softmax(logits / T) ─► keep tokens that start with the partial word
                     ─► renormalise ─► top 20
bars, ghost text, token strip ◄── result
```

1. **Model.** [`Xenova/gpt2`](https://huggingface.co/Xenova/gpt2) (124M parameters) runs in a Web Worker via [Transformers.js](https://huggingface.co/docs/transformers.js) 4.x on ONNX Runtime WebAssembly. The 16-bit weights (~250 MB) download once and are then cached by the browser.
2. **Forward pass.** The text becomes token ids (an empty text becomes `<|endoftext|>`). One forward pass gives a logit for every vocabulary token at the last position. The last-position logits are cached per context string, so typing letters inside a word, or moving a slider, needs no new model run (1–3 ms instead of ~100 ms).
3. **Probabilities.** `softmax(logits / T)` over all 50,257 tokens, then the top 20 come from a size-k heap with no full sort. Top-p marks where the cumulative probability first reaches *p*.
4. **The partial-word rule.** GPT-2 tokens carry their leading space (`␣mom`, not `mom`). The text is split into *context* + *partial word*, following GPT-2's own pre-tokenizer (`"I love my m"` → `"I love my"` + `"␣m"`). The model runs on the context, and only tokens whose text starts with the partial word are kept and renormalised. That's exact, because every logit is available. If the top match *is* the partial word (the word looks finished), the view switches to the next token after the full text. If nothing matches, it falls back to the full text and says so.
5. **No stale ghosts.** The main thread keeps one request in flight and only sends the newest text when it returns (coalescing, no fixed debounce). Each requester has its own pending slot (a "lane": the editor, and each How It Works demo), with the editor served first, so a demo can never replace what the editor asked for. The ghost is only drawn when the result belongs to exactly the text in the editor.

**Local model columns** (optional) talk to a `llama-server` on the visitor's own machine (`POST /completion` with `n_probs: 100`, `POST /tokenize`). The same pipeline runs on the top 100 tokens the server returns (`src/model/topN.ts`), with two honest differences: the mid-word filter can only search those 100, and temperature is estimated from them (see [Run a local model](#run-a-local-model)). Each server has its own request queue, so a slow one never holds up GPT-2.

The core logic (`src/model/math.ts`, `predict.ts`, `topN.ts`, `bytes.ts`) is pure TypeScript with no DOM or ML imports. It's shared by the worker, the unit tests and the verification script.

## Verification

The numbers are checked against the reference implementation, Hugging Face `transformers` + PyTorch in fp32, on 13 prompts (empty text, punctuation, numbers, newlines, non-ASCII, a 180-token paragraph). The comparison runs the app's own code path in Node.

| weights | download | #1 token matches PyTorch | top-20 overlap | worst \|Δp\| |
|---|---|---|---|---|
| fp32 | 501 MB | 13/13 | 100% (identical order) | 0.0000038 |
| **fp16 (used)** | **251 MB** | **13/13** | **99.2%** | **0.0055** |
| q8 | 128 MB | 8/13 | 78.5% | 0.13 |

The 8-bit file would have halved the download, but it changed GPT-2's favourite token on 5 of 13 prompts. For example, "Once upon a" gives "visit" instead of "time". For an app whose point is showing the *real* numbers, that wasn't acceptable. Full report: [`docs/artefacts/verify-2026-12-07.txt`](docs/artefacts/verify-2026-12-07.txt).

## Run a local model

GPT-2 is small (124M parameters, 2019). To see a newer, bigger model make the same kind of prediction, run one on your own computer with [llama.cpp](https://github.com/ggml-org/llama.cpp) and connect it to the page. It works with the hosted site and with `npm run dev`. Your text only goes to your own machine.

!["The capital of France is" in compare mode: GPT-2's top guess is "the" (8.6%), while Qwen2.5-3B and 7B both put "Paris" first (50.7% and 43.9%)](docs/artefacts/ui-after-compare-capital-of-france.jpg)

**1. Install llama.cpp**

| OS | Command |
|---|---|
| macOS | `brew install llama.cpp` (needs [Homebrew](https://brew.sh)) |
| Windows | `winget install llama.cpp` in PowerShell, then open a new terminal so the command is found |
| Linux | `brew install llama.cpp`, or a build from the [releases page](https://github.com/ggml-org/llama.cpp/releases) |

**2. Start a model.** The same command on every OS. The first run downloads Qwen2.5-3B (about 2 GB, a *base* model, not a chat model) and then serves it on your computer only:

```bash
llama-server -hf mradermacher/Qwen2.5-3B-GGUF:Q4_K_M --port 8080 -c 2048
```

Leave that terminal open. It's ready when it says the server is listening.

**3. Connect.** Click **Local models** at the top right of the page, enter `http://localhost:8080` and click **Connect**. **The port in the address must match the number after `--port`**: `--port 8081` → `http://localhost:8081`. The setup guide in the page fills in the commands for whatever address you type. Chrome and Edge ask to allow access to your local network; choose *Allow*.

**A second, bigger model** (7B, about 4.7 GB, needs ~16 GB of memory). Start it in another terminal on its own port and connect `http://localhost:8081`:

```bash
llama-server -hf mradermacher/Qwen2.5-7B-GGUF:Q4_K_M --port 8081 -c 2048
```

**A model from another company:** Gemma 3 4B base by Google (about 2.5 GB, fits in 8 GB like the 3B). `--no-mmproj` skips its image-reading add-on, which this app doesn't use. Connect `http://localhost:8082`:

```bash
llama-server -hf mradermacher/gemma-3-4b-pt-GGUF:Q4_K_M --no-mmproj --port 8082 -c 2048
```

Qwen2.5-3B and -7B share one tokenizer, so comparing them shows the effect of size alone. GPT-2 and Gemma each bring their own tokenizer: 50,257 tokens for GPT-2, 151,936 for Qwen and 262,144 for Gemma, and "unbelievable" splits as un·bel·iev·able, un·belie·vable and un·bel·ievable. Any GGUF model llama.cpp supports works; prefer base models over instruct/chat models, whose tuning skews the raw next-token odds.

**Notes**
- *Privacy:* llama-server listens on `127.0.0.1` by default, so nothing outside your computer can reach it. Don't add `--host 0.0.0.0`.
- *Browsers:* Chrome and Edge show a local-network permission prompt. Safari may block an HTTPS page from calling `http://localhost`; use Chrome, Edge or Firefox, or run the app locally (below).
- *Tested on macOS* (llama.cpp build b12977). The Windows and Linux steps follow llama.cpp's [official install guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md).
- `npm run verify:local -- http://localhost:8080` checks a running server: sorted probabilities, raw (temperature-independent) output, tokenizer round-trips and latency ([example report](docs/artefacts/verify-local-Qwen2.5-3B-2026-12-08.txt)).

**How exact is a local column?** llama-server reports a model's 100 most likely next tokens, not all ~150,000:
- At temperature 1 the numbers are the model's own (from the 4-bit file, which shifts them slightly from the full-precision model).
- Mid-word, only those 100 are searched. If none start with what you've typed, the column says so and shows the next token after the full text instead.
- Other temperatures are *estimated*: the unseen tokens are modelled as no likelier than the 100th. Measured against GPT-2's full logits, the estimate is exact at T = 1 and within 1.8 percentage points (median) at every temperature from 0.3 to 2.5; worst cases are 13 points at T = 1.5 ([report](docs/artefacts/temperature-estimate-2026-12-08.txt)).

## Run it locally

Requires Node 22+.

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm test             # unit tests (node:test, no extra dependencies)
npm run verify:temperature   # local-column temperature estimate vs. GPT-2's exact numbers
npm run lint
npm run build        # type-check + production build into dist/
```

Append `?weights=q8` (or `int8`, `uint8`, `fp32`) to the URL to try other weight files.

### Re-run the verification

```bash
python3 -m venv scripts/verify/.venv
scripts/verify/.venv/bin/pip install -r scripts/verify/requirements.txt
scripts/verify/.venv/bin/python scripts/verify/reference.py   # writes fixtures/gpt2_top20.json
npm run verify                                                 # or: npm run verify -- fp16
```

The fp32 run downloads ~500 MB once and fails if any prompt differs from PyTorch by more than 1e-4.

## Limitations

- **GPT-2 is small and from 2019.** Modern chatbots are far larger and instruction-tuned, so their guesses are much better. The mechanism shown here is the same.
- **fp16, not fp32.** The numbers are within 0.6 percentage points of full precision, and the #1 token matched on every test prompt, but they aren't bit-identical.
- **The mid-word filter finds single tokens only.** If what you've typed doesn't start any one token (rare words, many non-English words), the app shows the next-token view instead and labels it as a fallback.
- **1,024-token context window.** Longer text keeps only the most recent 1,024 tokens. GPT-2 is also mostly English.
- **First load is ~250 MB** (cached afterwards). Forward passes take about 100–300 ms on a laptop CPU, depending on text length.
- **Local models need setup and report only their top 100.** Visitors without a llama-server just see GPT-2. Local columns search only the top 100 mid-word, estimate temperature (see above), and use 4-bit compressed weights.

## Project layout

```
src/model/        pure pipeline (math, predict, topN, bytes, lru) + GPT-2 worker/client/runtime
                  + llama-server client (llamaApi, llamaClient) and the local-models store
src/components/   SiteHeader (tabs, status, theme), Editor (mirror-div ghost text), ModelColumn,
                  CandidateBars, TokenStrip, Controls, TryChips, HowItWorks (the five demos),
                  Drawer + LocalModelsPanel + SetupGuide, LoadingBar, Icon
src/hooks/        useNextToken (editor lane), useGpt2Demo (demo lanes), useLocalModels
                  (llama-server store), usePageTab (URL hash), useTheme
scripts/verify/   PyTorch reference (reference.py), Node comparison (compare.mts),
                  llama-server checks (local.mts), temperature-estimate measurement (approx-temp.mts)
docs/             build log and process artefacts
```

## Credits

GPT-2 by OpenAI · ONNX export by [Xenova](https://huggingface.co/Xenova/gpt2) · [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime Web · local models via [llama.cpp](https://github.com/ggml-org/llama.cpp), Qwen2.5 by Alibaba Cloud and Gemma 3 by Google (GGUF quantisations by [mradermacher](https://huggingface.co/mradermacher)) · fonts: Mulish, Instrument Sans and Spline Sans Mono (SIL Open Font License, self-hosted) · built by Ali Shamsi.
