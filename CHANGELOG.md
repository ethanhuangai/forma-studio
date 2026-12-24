# Changelog

All notable changes to Forma Studio are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-12-24

The paper-and-ink release: a quieter editorial look, a shared motion layer, and three new tools for your chats — search in Recents, Retry a reply, and edit and resend.

### Added

- **Search in Recents** — a quiet search field at the top of the Recents menu, and nowhere else. It filters chats by title and by the text inside messages; every word must match, and results stay newest first. Matched words get a blue mark in the title and in a two-line snippet of the matching message, with one short line when nothing matches. From the keyboard, opening Recents focuses the field; the arrow keys move the highlight through results, Enter opens the picked chat, and Escape clears the search and then closes the menu. Conversation summaries now carry the message text so the search runs locally (`lib/search-text.ts`).
- **Retry a reply** — a quiet Retry action on the last assistant reply (shown on hover or focus, faintly on touch screens) and a Retry button inside an error reply box. Retry sends the last user message again with the chat's model settings and replaces the old reply or the error box with a new streamed answer. Retry is hidden and the edit buttons are disabled while a reply is in progress.
- **Edit and resend** — a pencil beside your own messages (on hover, faintly on touch) opens an inline editor with Cancel and Resend. Enter resends, Shift+Enter adds a new line and Escape cancels. On resend, the edited message replaces the old one, every message after it is removed, and a new reply streams as normal. When later messages exist, an inline line asks first: “Edit and resend will remove the messages after this one.” with Cancel and Resend. The edited chat is saved to Recents like a normal send.
- **Paper-and-ink look** — new tokens and components in `app/globals.css`: ink `#0F1115` and off-white `#F5F6F7` surfaces, hairline borders, a small radius scale and one Forma blue accent family (`#93A9FF` on dark, `#5B7CFA`, `#3653E6` for blue text on light). No glass, glow, gradient or violet. Newsreader for the wordmark, headings and numbers, Instrument Sans for the interface and IBM Plex Mono for code.
- **Motion layer** — `app/motion.css` with one shared set of timings (150 ms quick, 220 ms base, 300 ms slow, 170 ms exits, 20 ms stagger). Views and messages settle in, menus open from the click point, panels rise and settle, the Chat/Code and Dark/Light pills glide, and Settings cards tilt up to 2.4 degrees toward the pointer (mouse only). Every animation moves only transform and opacity, with no bounce.
- **Reduced motion** — with `prefers-reduced-motion: reduce`, the movement becomes a 100 ms fade, tilt is turned off and the theme switches at once.
- **Theme switch reveal** — switching between Dark and Light grows the new theme as a circle from the theme button you clicked (480 ms, soft ease-out). Browsers without the View Transitions API get a 300 ms colour cross-fade. This replaces the old instant colour switch.
- **Docs and screenshots** — `docs/readme-banner.png`, `docs/social-preview.png`, brand marks in `docs/brand/` and 1440 × 900 screenshots in `docs/screenshots/` for both themes, Recents search, edit and resend, retry after an error, Settings, Usage, Skills, the model picker and the empty state.
- Release `v1.1.0`.

### Changed

- **Less clutter** — navigation stays in one top bar; recent chats, search, rename and delete live in the Recents menu; message actions stay hidden until hover or focus; Settings, Usage and Skills open as one calm sheet on the right.
- **Composer and empty state** — the empty state leads with the Forma mark and a serif question; the composer uses the paper-and-ink surfaces with the model picker inside it.
- `README.md` rewritten in the same style as Folio, with the banner, badges, both themes, screenshots, features, controls, stack, setup, data notes, project structure, brand and links.
- `package.json` and `package-lock.json` are version 1.1.0.

### Notes

- Code mode is still off in this release. The Code tab shows the short “Code is coming soon.” note and the code routes return HTTP 503.
- This is a local app. It listens on `127.0.0.1` only, has no login, and stores its data as plain JSON on this PC.

[1.1.0]: https://github.com/ethanhuangai/forma-studio/releases/tag/v1.1.0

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
