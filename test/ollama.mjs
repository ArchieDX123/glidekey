// Real model over the Chat Completions adapter. Usage: node test/ollama.mjs <model>
import { createSession } from '../src/main/providers/index.js';
const s = createSession({ providerId: 'ollama', model: process.argv[2], system: 'You operate a PC with the tools. Screen: 1000x600 pixels. The Send button is at [420, 310].' });
console.log('models:', await s.models());
s.addUser('Click the Send button.');
const r = await s.step({ signal: AbortSignal.timeout(80000) });
console.log(JSON.stringify(r));
if (r.calls.length) { s.addResults(r.calls, r.calls.map(() => ({ text: 'OK, the message was sent.' })), {}); console.log(JSON.stringify(await s.step({ signal: AbortSignal.timeout(60000) }))); }
