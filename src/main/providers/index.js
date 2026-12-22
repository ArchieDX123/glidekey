import { provider } from './catalog.js';
import { AnthropicSession } from './anthropic.js';
import { ResponsesSession, ChatSession } from './openai.js';

export function createSession({ providerId, key, model, baseURL, effort = 'low', system = '' }) {
  const p = provider(providerId);
  const url = baseURL || p.baseURL;
  if (p.kind !== 'anthropic' && !/^https?:\/\//.test(url ?? '')) throw new Error('Base URL missing');
  const Session = { anthropic: AnthropicSession, responses: ResponsesSession, chat: ChatSession }[p.kind];
  return new Session({ key, model, effort, system, baseURL: url });
}
