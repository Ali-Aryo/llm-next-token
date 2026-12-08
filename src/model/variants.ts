/**
 * ONNX weight files in Xenova/gpt2. transformers.js 4.x builds the file name as
 * `onnx/<model_file_name><dtype suffix>.onnx` with model_file_name defaulting
 * to "model"; the legacy 8-bit export only exists as
 * `decoder_model_merged_quantized.onnx`, so each variant names its file.
 *
 * Kept free of transformers.js imports so the main thread can use it.
 * Fidelity vs. PyTorch fp32 is measured by `npm run verify` (see docs/build-log.md).
 */
export const VARIANTS = {
  q8: { dtype: 'q8', file: 'decoder_model_merged', mb: 128 },
  int8: { dtype: 'int8', file: 'model', mb: 281 },
  uint8: { dtype: 'uint8', file: 'model', mb: 281 },
  fp16: { dtype: 'fp16', file: 'model', mb: 251 },
  fp32: { dtype: 'fp32', file: 'decoder_model_merged', mb: 501 },
} as const

export type Variant = keyof typeof VARIANTS

export const DEFAULT_VARIANT: Variant = 'fp16'

export function isVariant(v: string | null | undefined): v is Variant {
  return v != null && Object.hasOwn(VARIANTS, v)
}
