// Names whose trailing digits belong to the word (spec: Ambiguous digits).
// A token matches as a whole: the run of letters and digits ending in the glued digits.
export const DEFAULT_KEEP = [
  // the spec's examples
  "Qwen3", "R1", "v3", "INT8", "AVX2", "DDR5", "FP32", "SHA256",
  // what the first eight reports needed
  "F1", "EXL2", "GPT4", "o1", "o3", "H100", "A100", "V100", "Opus4", "Sonnet4", "Haiku3", "Llama3",
  "Gemma3", "Phi3", "Python3", "ES6", "CUDA12", "CUDA11",
  // batch 3 (cleanup.md): quantisation and model names, Q4 before K_M, v6 releases
  "NVFP4", "Q4", "NL2", "v6", "qwen3",
];

/** @param {string[]} [extra] */
export const keepSet = (extra = []) => new Set([...DEFAULT_KEEP, ...extra]);
