# aReader

aReader is a Chrome extension for distraction-free reading, ADHD-friendly focus tools, dyslexia support, contextual AI assistance, and text-to-speech.

## Live demo

[areader.jiesen-huang.com](https://areader.jiesen-huang.com)

## Architecture

- The extension is entirely static and lives in `aReader/`.
- Gemini requests are sent to the server-side proxy at `https://areader.jiesen-huang.com/api`.
- The Gemini API key remains in the Cloudflare Worker secret store and is never shipped with the extension.
- Text-to-speech uses the browser's native Web Speech API and does not require Google Cloud credentials.
- No local Flask service, service-account JSON, or end-user API key is required.

## Install locally

1. Clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the `aReader/` directory.

## Development

The extension has no build step. Reload it from `chrome://extensions` after changing its JavaScript, CSS, or manifest.

The production AI proxy is implemented in the separate `web-areader` Next.js project. Its default production model is `gemini-3.7-flash`, configurable with the server-side `GEMINI_MODEL` environment variable.

## Security

- Never commit API keys, `.env` files, service-account JSON, or generated deployment bundles.
- Restrict production API keys to only the APIs and deployment surfaces they require.
- Rotate a credential immediately if it is ever committed or printed in logs.

## Features

- Reader mode
- ADHD focus assistance
- OpenDyslexic font support
- Context-aware Gemini assistant
- Native browser text-to-speech
- Per-tab state management
