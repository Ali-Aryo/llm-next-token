/**
 * GPT-2 loading + forward pass via transformers.js. Shared by the browser worker
 * and the Node verify script, so the numbers they produce come from the same code.
 */
import {
  AutoModelForCausalLM,
  AutoTokenizer,
  Tensor,
  type DeviceType,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type ProgressCallback,
} from '@huggingface/transformers'
import { buildVocab, type Vocab } from './bytes.ts'
import { prepareInputIds } from './predict.ts'
import { VARIANTS, type Variant } from './variants.ts'

export const MODEL_ID = 'Xenova/gpt2'

export interface Gpt2 {
  tokenizer: PreTrainedTokenizer
  model: PreTrainedModel
  vocab: Vocab
  variant: Variant
  device: DeviceType
}

export async function loadGpt2(opts: {
  variant: Variant
  device?: DeviceType
  progress_callback?: ProgressCallback
}): Promise<Gpt2> {
  const { dtype, file } = VARIANTS[opts.variant]
  const device = opts.device ?? 'wasm'
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback: opts.progress_callback }),
    AutoModelForCausalLM.from_pretrained(MODEL_ID, {
      dtype,
      device,
      model_file_name: file,
      progress_callback: opts.progress_callback,
    }),
  ])
  return { tokenizer, model, vocab: buildGpt2Vocab(tokenizer), variant: opts.variant, device }
}

/** decode([id]) and the raw byte-level piece for every id, computed once. */
export function buildGpt2Vocab(tokenizer: PreTrainedTokenizer): Vocab {
  const raw: string[] = []
  for (const [piece, id] of tokenizer.get_vocab()) raw[id] = piece
  const decoded: string[] = new Array(raw.length)
  for (let id = 0; id < raw.length; id++) {
    decoded[id] = tokenizer.decode([id], { clean_up_tokenization_spaces: false })
  }
  return buildVocab(decoded, raw)
}

/** Token ids for a piece of user text (no special tokens added). */
export function encode(tokenizer: PreTrainedTokenizer, text: string): number[] {
  return tokenizer.encode(text, { add_special_tokens: false })
}

/**
 * One forward pass; returns a copy of the logits at the last position
 * (length = vocab size). Empty context → <|endoftext|>.
 */
export async function lastLogits(gpt2: Gpt2, context: string): Promise<Float32Array> {
  const ids = prepareInputIds(encode(gpt2.tokenizer, context))
  const L = ids.length
  const input_ids = new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, L])
  const attention_mask = new Tensor('int64', new BigInt64Array(L).fill(1n), [1, L])
  const out = (await gpt2.model({ input_ids, attention_mask })) as { logits: Tensor }
  const V = out.logits.dims[2]
  const data = out.logits.data as Float32Array
  return data.slice((L - 1) * V, L * V)
}
