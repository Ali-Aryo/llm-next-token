"""
Reference next-token distributions from Hugging Face `transformers` (PyTorch, fp32).

For every prompt in prompts.json, runs GPT-2 once and saves the top-20
{id, token, prob} at T=1 over the full vocabulary. compare.mts checks the
browser pipeline (transformers.js + src/model/math.ts) against this file.

Context handling mirrors src/model/predict.ts `prepareInputIds`:
  - no special tokens are added to non-empty text
  - empty text -> [<|endoftext|>] (id 50256)
  - only the last 1024 tokens are kept

Usage:
  python3 -m venv scripts/verify/.venv
  scripts/verify/.venv/bin/pip install -r scripts/verify/requirements.txt
  scripts/verify/.venv/bin/python scripts/verify/reference.py
"""

import json
import platform
from datetime import datetime, timezone
from pathlib import Path

import torch
import transformers
from transformers import GPT2LMHeadModel, GPT2TokenizerFast

HERE = Path(__file__).parent
PROMPTS = json.loads((HERE / "prompts.json").read_text())
OUT = HERE / "fixtures" / "gpt2_top20.json"
K = 20
BOS_ID = 50256
MAX_CONTEXT_TOKENS = 1024


def main() -> None:
    tok = GPT2TokenizerFast.from_pretrained("gpt2")
    model = GPT2LMHeadModel.from_pretrained("gpt2", torch_dtype=torch.float32)
    model.eval()

    results = []
    with torch.no_grad():
        for prompt in PROMPTS:
            ids = tok.encode(prompt, add_special_tokens=False) or [BOS_ID]
            ids = ids[-MAX_CONTEXT_TOKENS:]
            logits = model(torch.tensor([ids])).logits[0, -1]
            probs = torch.softmax(logits.double(), dim=-1)
            top = torch.topk(probs, K)
            results.append(
                {
                    "prompt": prompt,
                    "input_ids": ids,
                    "top": [
                        {
                            "id": int(i),
                            "token": tok.decode([int(i)], clean_up_tokenization_spaces=False),
                            "prob": float(p),
                        }
                        for p, i in zip(top.values, top.indices)
                    ],
                }
            )
            print(f"{prompt[:40]!r:44} -> {results[-1]['top'][0]['token']!r} "
                  f"{results[-1]['top'][0]['prob']:.4f}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "model": "gpt2 (Hugging Face transformers, PyTorch fp32)",
                "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "versions": {
                    "python": platform.python_version(),
                    "torch": torch.__version__,
                    "transformers": transformers.__version__,
                },
                "temperature": 1.0,
                "k": K,
                "results": results,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n"
    )
    print(f"wrote {OUT.relative_to(HERE.parent.parent)}")


if __name__ == "__main__":
    main()
