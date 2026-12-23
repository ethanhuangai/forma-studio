# Changelog

All notable changes to Forma Studio are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-22

The first public release of Forma Studio.

Forma Studio is a calm, local chat workspace that runs on your own Google AI Studio (Gemini) API key.

### Added

- Chat with your Gemini models: streaming replies, Markdown and code blocks, a stop button, and a searchable model picker inside the message box (54 models available to the key).
- Server-side key: the API key stays on the local server in `.env` (or in the saved key file on this PC) and never reaches the browser.
- Chat history saved on this PC, with a Recents menu in the top bar, rename and delete.
- Usage panel: real token and request counts from Gemini, a 14-day chart, a breakdown by model, recent requests, and the details of any rate-limit (429) errors from Google.
- Skills: slash commands from the message box, with `/tldr` and `/review` ready to use. Add, edit and delete your own.
- Settings: API key, temperature, max output tokens, system prompt, theme and font size.
- Dark and light theme, with ink `#0F1115`, off-white `#F5F6F7` and the lighter Forma blue `#93A9FF` for accents.
- Top navigation with New chat, Recents, Usage, Skills, Settings and the connection status.
- Forma dot logo: a serif F with a blue period, used in the top bar, on assistant replies, and as the app icon and favicon.
- Type pairing from `next/font`: Newsreader for headings, Instrument Sans for the interface, IBM Plex Mono for code and numbers.
- MIT License in `LICENSE`.

### Coming soon

- Code mode is off in this release. The Code tab shows a short "Code is coming soon." note. The code files and routes stay in the repo for a later release.

### Notes

- This is a local app. It listens on `127.0.0.1` only, has no login, and stores its data as plain JSON on this PC.

[1.0.0]: https://github.com/ethanhuangai/forma-studio/releases/tag/v1.0.0
