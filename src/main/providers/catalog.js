// Every provider Glidekey knows. `kind` picks the wire format; "custom" accepts any OpenAI-compatible URL.
export const PROVIDERS = [
  { id: 'anthropic', name: 'Claude (Anthropic)', kind: 'anthropic', model: 'claude-opus-5-6', speeds: { fastest: 'claude-haiku-5-5', default: 'claude-sonnet-5-6', thorough: 'claude-opus-5-6' }, keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', name: 'ChatGPT (OpenAI)', kind: 'responses', baseURL: 'https://api.openai.com/v1', model: 'gpt-6.2-sol', speeds: { fastest: 'gpt-6.1-terra', default: 'gpt-6.2-sol', thorough: 'gpt-6.2-sol' }, keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'google', name: 'Gemini (Google)', kind: 'chat', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-helium', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'chat', baseURL: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-opus-5.6', speeds: { fastest: 'anthropic/claude-haiku-5.5', default: 'anthropic/claude-sonnet-5.6', thorough: 'anthropic/claude-opus-5.6' }, keyUrl: 'https://openrouter.ai/keys' },
  { id: 'xai', name: 'Grok (xAI)', kind: 'chat', baseURL: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai' },
  { id: 'mistral', name: 'Mistral', kind: 'chat', baseURL: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'groq', name: 'Groq', kind: 'chat', baseURL: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys' },
  { id: 'qwen', name: 'Qwen (Alibaba)', kind: 'chat', baseURL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', keyUrl: 'https://modelstudio.console.alibabacloud.com' },
  { id: 'moonshot', name: 'Kimi (Moonshot)', kind: 'chat', baseURL: 'https://api.moonshot.ai/v1', keyUrl: 'https://platform.moonshot.ai/console/api-keys' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'chat', baseURL: 'https://api.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'zai', name: 'GLM (Z.ai)', kind: 'chat', baseURL: 'https://api.z.ai/api/paas/v4', keyUrl: 'https://z.ai/manage-apikey/apikey-list' },
  { id: 'minimax', name: 'MiniMax', kind: 'chat', baseURL: 'https://api.minimax.io/v1', keyUrl: 'https://platform.minimax.io' },
  { id: 'cohere', name: 'Cohere', kind: 'chat', baseURL: 'https://api.cohere.ai/compatibility/v1', keyUrl: 'https://dashboard.cohere.com/api-keys' },
  { id: 'together', name: 'Together AI', kind: 'chat', baseURL: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys' },
  { id: 'fireworks', name: 'Fireworks', kind: 'chat', baseURL: 'https://api.fireworks.ai/inference/v1', keyUrl: 'https://app.fireworks.ai/settings/users/api-keys' },
  { id: 'deepinfra', name: 'DeepInfra', kind: 'chat', baseURL: 'https://api.deepinfra.com/v1/openai', keyUrl: 'https://deepinfra.com/dash/api_keys' },
  { id: 'cerebras', name: 'Cerebras', kind: 'chat', baseURL: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai' },
  { id: 'sambanova', name: 'SambaNova', kind: 'chat', baseURL: 'https://api.sambanova.ai/v1', keyUrl: 'https://cloud.sambanova.ai/apis' },
  { id: 'nvidia', name: 'NVIDIA NIM', kind: 'chat', baseURL: 'https://integrate.api.nvidia.com/v1', keyUrl: 'https://build.nvidia.com' },
  { id: 'huggingface', name: 'Hugging Face', kind: 'chat', baseURL: 'https://router.huggingface.co/v1', keyUrl: 'https://huggingface.co/settings/tokens' },
  { id: 'vercel', name: 'Vercel AI Gateway', kind: 'chat', baseURL: 'https://ai-gateway.vercel.sh/v1', keyUrl: 'https://vercel.com/dashboard/ai-gateway' },
  { id: 'ollama', name: 'Ollama (local)', kind: 'chat', baseURL: 'http://localhost:11434/v1', keyless: true, editableURL: true },
  { id: 'lmstudio', name: 'LM Studio (local)', kind: 'chat', baseURL: 'http://localhost:1234/v1', keyless: true, editableURL: true },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', kind: 'chat', baseURL: '', keyless: true, editableURL: true },
];
/** The model for a speed, unless the person picked one of their own. */
export const modelFor = (p, speed) => p.speeds?.[speed] ?? p.model ?? '';
export const isSpeedModel = (p, model) => !!p.speeds && Object.values(p.speeds).includes(model);
export const provider = id => PROVIDERS.find(p => p.id === id) ?? PROVIDERS[0];

/** Models trained to answer clicks on a 0-1000 grid instead of pixels. */
export const usesNormalizedCoords = model => /gemini|qwen3-vl/i.test(model);
