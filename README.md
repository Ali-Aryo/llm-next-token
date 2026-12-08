# Next-Token Visualizer

**See, live as you type, how a real language model picks its next token.**

ChatGPT feels like it "writes answers". Underneath, it repeatedly does one small thing: it looks at the text so far, gives every token in its vocabulary a probability, and picks one. This app makes that loop visible with a real model (GPT-2) running entirely in your browser. Nothing is simulated: every percentage on screen comes straight from the model's output.

![Typing "…play with her m": GPT-2's top 20 completions, with "mother" at 32%](docs/screenshot.jpg)

- **Ghost text:** GPT-2's #1 guess appears in gray after your cursor. Press <kbd>Tab</kbd> to accept it.
- **Live top-20 bars:** the 20 most likely next tokens out of 50,257, updated on every keystroke. Click one to insert it.
- **Mid-word predictions:** halfway through a word, the bars show only tokens that start with the letters typed, rescaled to 100%. Watch them reshuffle as you type `m → mu → mus`.
- **Token strip:** your text as GPT-2 sees it, split into coloured tokens (hover for the ID).
- **Temperature and top-p:** see how the sampling knobs chatbots use reshape the distribution.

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
5. **No stale ghosts.** The main thread keeps one request in flight and only sends the newest text when it returns (coalescing, no fixed debounce). The ghost is only drawn when the result belongs to exactly the text in the editor.

The core logic (`src/model/math.ts`, `predict.ts`, `bytes.ts`) is pure TypeScript with no DOM or ML imports. It's shared by the worker, the unit tests and the verification script.

## Verification

The numbers are checked against the reference implementation, Hugging Face `transformers` + PyTorch in fp32, on 13 prompts (empty text, punctuation, numbers, newlines, non-ASCII, a 180-token paragraph). The comparison runs the app's own code path in Node.

| weights | download | #1 token matches PyTorch | top-20 overlap | worst \|Δp\| |
|---|---|---|---|---|
| fp32 | 501 MB | 13/13 | 100% (identical order) | 0.0000038 |
| **fp16 (used)** | **251 MB** | **13/13** | **99.2%** | **0.0055** |
| q8 | 128 MB | 8/13 | 78.5% | 0.13 |

The 8-bit file would have halved the download, but it changed GPT-2's favourite token on 5 of 13 prompts. For example, "Once upon a" gives "visit" instead of "time". For an app whose point is showing the *real* numbers, that wasn't acceptable. Full report: [`docs/artefacts/verify-2026-12-07.txt`](docs/artefacts/verify-2026-12-07.txt).

## Run it locally

Requires Node 22+.

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm test             # unit tests (node:test, no extra dependencies)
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

## Project layout

```
src/model/        pure pipeline (math, predict, bytes, lru) + worker, client, transformers.js runtime
src/components/   Editor (mirror-div ghost text), CandidateBars, TokenStrip, Controls, Explainer, LoadingBar
src/hooks/        useNextToken: React binding to the worker client
scripts/verify/   PyTorch reference (reference.py) and Node comparison (compare.mts)
docs/             build log and process artefacts
```

## Credits

GPT-2 by OpenAI · ONNX export by [Xenova](https://huggingface.co/Xenova/gpt2) · [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime Web · built by Ali Shamsi.
