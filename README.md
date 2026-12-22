# Glidekey

Control your Windows PC or Mac by voice or text, with **your own AI API key**. Free and open source (MIT).
Inspired by ChatGPT Skydive. Not affiliated with or endorsed by OpenAI, Anthropic, Google or any other provider.

*Nederlands: zie [onderaan](#nederlands).*

## What it does
- Press **Ctrl + Space** (Mac: **Option + Space**), then type or talk. Glidekey looks at your screen, moves the mouse, clicks, scrolls and types in any app.
- Steer while it works: "no, the other one". It ignores talk that is not meant for it. Touch your mouse or keyboard and it waits for you.
- Stop at any time: the stop button, or **Esc twice**.
- Draws circles, arrows and notes on your screen to explain something instead of doing it.
- Asks before sending, deleting, paying, installing or changing settings.
- Works across multiple monitors.
- Speech recognition runs on your own PC (25 European languages, detected by itself), or through OpenAI, Groq, Mistral or your own server.

## Bring your own key
Claude, ChatGPT (OpenAI), Gemini, OpenRouter, Grok, Mistral, Groq, Qwen, Kimi, DeepSeek, GLM, MiniMax, Cohere, Together, Fireworks, DeepInfra, Cerebras, SambaNova, NVIDIA, Hugging Face, Vercel AI Gateway, Ollama and LM Studio (local), and any other OpenAI-compatible address.

The model must support **images and tools**. Quality differs a lot between models. You pay your provider for what you use; each round sends a screenshot.

## Speed
**Smarter** (the default) is the best balance for Claude, ChatGPT and OpenRouter. **Fastest** picks a cheaper, quicker model that makes more mistakes. **Smartest** is slower and best at hard tasks. A model you enter yourself is always kept.

## Privacy
- Glidekey has no server, account or tracking. Screenshots go straight from your PC to the provider you chose, and Glidekey does not save them.
- While the microphone is on, Glidekey turns everything it hears nearby into text. With local speech recognition the sound stays on your PC, but the text goes to your AI provider, also when it was meant for someone else. Turn the microphone off during private conversations.
- Keys are encrypted by your system (DPAPI on Windows, Keychain on Mac).
- Everything visible on the active monitor is sent. Close sensitive windows. Blocked apps are never operated, and no screenshot is taken while one is in front, but a blocked app *behind* another window can still be visible.

## Speech recognition
Uses [NVIDIA Parakeet TDT 0.6b v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) (CC BY 4.0, ONNX version by istupakov) and [Silero VAD](https://github.com/snakers4/silero-vad) (MIT). The model (660 MB) is downloaded once, the first time you turn on the microphone, and uses about 1 GB of memory. It works best when you are clearly closer to the microphone than other people. On Macs with an Intel chip, choose a provider for speech.

## Limits, compared with Skydive
- Skydive watches live video with its own specialised model. Glidekey sends a screenshot per round to a general model, so it is slower.
- The model judges what is risky and can be wrong or be misled by text on screen. Keep watching.
- Mac support is new and has not been tested on many machines. It needs Accessibility and Screen Recording permission.
- On Windows, apps that run as administrator cannot be controlled.
- The download is not code-signed, so Windows and macOS warn the first time.

## Development
```
npm install
npm start          # run
npm test           # unit tests
npm run test:e2e   # drives a real window; takes over the mouse for a few seconds
npm run dist       # installer and portable exe in dist/
```

Build from a short folder path: the installer step failed in a folder with a path of about 190 characters and worked from a short one.

## Nederlands
Bedien je pc met je stem of door te typen, met je eigen API-key. Installeer Glidekey, kies je aanbieder, plak je key en klik op **Verbinding testen**. Daarna open je het paneel met **Ctrl + Spatie**. Stoppen kan altijd met de stopknop of **2× Esc**. Je betaalt je aanbieder zelf voor het gebruik. Alles wat op het actieve scherm staat gaat naar die aanbieder, dus sluit vensters met gevoelige gegevens.
