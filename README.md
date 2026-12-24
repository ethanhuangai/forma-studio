# Forma Studio

<p align="center">
  <img src="docs/readme-banner.png" alt="Forma Studio — the Forma dot mark and wordmark" width="880" />
</p>

<p align="center">
  <a href="https://github.com/ethanhuangai/forma-studio/releases/tag/v1.1.0"><img src="https://img.shields.io/badge/version-1.1.0-5B7CFA" alt="Forma Studio 1.1.0" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5B7CFA" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-0F1115?logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Gemini-API-93A9FF" alt="Google Gemini API" />
</p>

Forma Studio is a calm, local chat workspace that runs on your own Google AI Studio (Gemini) API key. Open a chat, ask your question, and get a clear reply with Markdown and code. Your conversations, skills and usage log stay in a local `data/` folder on your computer, and your API key stays on the local server.

Version 1.1 is the paper-and-ink release: a quieter editorial look, a shared motion layer, and three new tools for your chats — search inside **Recents**, **Retry** a reply, and **edit** any of your messages and resend them.

## Design

Forma Studio 1.1 uses paper and ink: ink `#0F1115` and off-white `#F5F6F7` surfaces, hairline borders, a small radius scale, and one accent family — Forma blue. There is no glass, no glow, no gradient and no violet.

- **Paper and ink** — dark mode pairs ink `#0F1115` with quiet raised surfaces (`#151920`, `#14171E`, `#171B23`) and off-white text `#F5F6F7`. Light mode pairs an off-white `#F5F6F7` canvas with white cards and ink text `#0F1115`. Borders are hairlines: a light line on dark, a dark line on light.
- **One accent, used sparingly** — Forma blue `#5B7CFA`, with the light step `#93A9FF` on dark and the deep step `#3653E6` for readable blue text on light. The accent shows up in the logo period, the active tab, links, the selected model, focus rings and text highlights. Primary buttons are light blue with ink text on dark, and ink with off-white text on light. Red is kept for errors only.
- **Typography** — **Newsreader** (an editorial serif) for the wordmark, headings, the empty state and the stat numbers; **Instrument Sans** for the interface, messages and buttons; **IBM Plex Mono** for code, model names and numbers. The fonts come from `next/font`, are fetched at build time and served from this PC, so the page makes no Google Fonts request at runtime.
- **Less clutter** — navigation lives in one quiet top bar (there is no sidebar): brand, the Chat and Code switch, New chat, Recents, Usage, Skills, Settings and the connection status. Recent chats, search, rename and delete live in the **Recents** menu only. Message actions (the edit pencil and Retry) stay hidden until you hover a message, or show faintly on touch screens, so a thread carries no buttons. Settings, Usage and Skills open as one calm sheet on the right.
- **Calm motion** — one shared motion layer in `app/motion.css` with one set of timings: 150 ms quick, 220 ms base, 300 ms slow, 170 ms exits and a 20 ms stagger. Views and messages settle in, menus open from the point you clicked, panels rise and settle, the Chat/Code and Dark/Light pills glide, and Settings cards tilt up to 2.4 degrees toward the pointer (mouse only). Every animation moves only transform and opacity, with no bounce. With `prefers-reduced-motion: reduce`, the movement becomes a 100 ms fade, tilt is turned off and the theme switches at once.
- **Theme switch reveal** — switching between Dark and Light grows the new theme as a circle from the theme button you clicked, in 480 ms with a soft ease-out. Browsers without the View Transitions API get a 300 ms colour cross-fade instead.
- **Forma dot logo** — a serif F with a blue period mark. The F takes the text colour and the period stays Forma blue. It sits in the top bar, the empty state, on assistant replies, and as the app icon and favicon on an ink tile.

## Two themes

Dark is the default. Both themes share the same layout, type and motion.

| | Dark | Light |
| --- | --- | --- |
| **Chat** | ![Forma Studio in dark with Retry under the last reply](docs/screenshots/chat-dark.png) | ![Forma Studio in light with the edit pencil beside a user message](docs/screenshots/chat-light.png) |

- **Dark** — ink `#0F1115` canvas, a quiet blue-ink wash for your own messages (`#171D2C`), and code blocks on a deeper ink. Text is off-white `#F5F6F7`; the accent is the lighter blue `#93A9FF`.
- **Light** — off-white `#F5F6F7` canvas, white cards and inputs, and code blocks on a soft `#F1F3F6`. Text is ink `#0F1115`; the accent is `#5B7CFA` with `#3653E6` for blue text.
- The theme and font size are saved in your browser for this address and applied before the first paint, so there is no flash on reload.

## More of the app

| Recents search | Edit and resend |
| --- | --- |
| ![Recents menu with search “10”, highlighted titles and message snippets](docs/screenshots/recents-search-dark.png) | ![Editing a message inline with the remove-later-messages confirm line](docs/screenshots/edit-resend-dark.png) |
| **Error reply with Retry** | **Settings** |
| ![An error reply box with a Retry button](docs/screenshots/error-retry-dark.png) | ![Settings: connection, generation and appearance](docs/screenshots/settings-dark.png) |
| **Usage** | **Model picker** |
| ![Usage panel with real token counts, a 14 day chart and a model breakdown](docs/screenshots/usage-dark.png) | ![Model picker with the model list](docs/screenshots/models-dark.png) |
| **Skills** | **A new chat** |
| ![Skills panel with the /tldr and /review skills](docs/screenshots/skills-dark.png) | ![Empty state: What would you like to think through?](docs/screenshots/new-chat-dark.png) |

More screenshots for the light theme are in `docs/screenshots/`: `recents-search-light.png`, `edit-resend-light.png`, `settings-light.png` and `new-chat-light.png`.

## Features

- **Chat** — streaming replies with Markdown, fenced code blocks with syntax colour and a Copy button, a stop button while a reply runs, and a thinking-dots state before the first word arrives. The model list comes from your key; with the key tested here it lists 54 models.
- **Model picker** — a searchable list of every model your key can use, right inside the message box. General Gemini text models come first; `gemini-3.5-flash-lite` is the default.
- **Search in Recents** — a quiet search field at the top of the Recents menu, and nowhere else. It filters chats by title and by the text inside messages; every word you type must match, and results stay newest first. Matched words get a blue mark in the title and in a two-line snippet of the matching message. When nothing matches, one short line says so. From the keyboard, opening Recents focuses the field; the arrow keys move a highlight through the results, Enter opens the picked chat, and Escape clears the search and then closes the menu.
- **Retry a reply** — the last reply has a quiet Retry action next to the model name (it shows on hover or focus, and faintly on touch screens). An error reply box has a Retry button inside it. Retry sends the last user message again with the chat's model settings and replaces the old reply or the error box with a new streamed answer. While a reply is in progress, Retry is hidden and the edit buttons are disabled.
- **Edit and resend** — a pencil beside your own messages (on hover, faintly on touch) opens an inline editor in place of the bubble, with Cancel and Resend. Enter resends, Shift+Enter adds a new line, and Escape cancels. On resend, the edited message replaces the old one, every message after it is removed, and a new reply streams as normal. If the chat has later messages, a short inline line asks first: “Edit and resend will remove the messages after this one.” with Cancel and Resend. The edited chat is saved to Recents like any other send.
- **Recents** — every chat is saved on this PC. Open **Recents** in the top bar to search, switch, rename (pencil) or delete (trash) chats. **New chat** starts a fresh one.
- **Usage** — real token and request counts from Gemini for today, this week and this month, an all-time total, a 14-day bar chart, a breakdown by model, the 12 most recent requests, and Google's own details for any rate-limit (429) errors. Nothing is estimated.
- **Skills** — slash commands for the message box. `/tldr` (a short summary) and `/review` (review code for real bugs, then for clarity) come ready. Add, edit and delete your own in the **Skills** panel. Type `/` in the message box to see the skills; the model gets the skill instructions with that message.
- **Settings** — connection status, Gemini API key, temperature, max output tokens, system prompt, theme and font size. Saved across reloads.
- **Code mode is coming soon** — the Code tab shows a short “Code is coming soon.” note in this release. Code mode is off. See [Code mode (coming soon)](#code-mode-coming-soon).
- **Key stays on the server** — the API key is read on the local server from `.env` (or from a key you save in Settings) and is sent only to `https://generativelanguage.googleapis.com`. It never reaches the browser.
- **Local data** — chats, skills, the usage log and a saved key are plain JSON files in `data/` on this PC. There is no account, no sync and no telemetry.

## Controls

| Key | Action |
| --- | --- |
| `Enter` | Send a message; in the inline editor, resend the edited message |
| `Shift+Enter` | Add a new line in the message box or the inline editor |
| `/` | Open the skills menu in the message box |
| `↑` `↓`, `Enter` or `Tab`, `Esc` | Move through the skills menu, pick one, or close it |
| `↑` `↓` | In the Recents search field: move the highlight through the results |
| `Enter` | In the Recents search field: open the highlighted chat |
| `Esc` | In Recents: leave a rename, then clear the search, then close the menu. In the inline editor: cancel. In a panel: close it. |

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router) + React 19 + TypeScript 5 |
| Styling | Hand-written CSS: design tokens and components in `app/globals.css`, the motion layer in `app/motion.css`. No CSS framework |
| Markdown | `react-markdown` with `remark-gfm` and `rehype-highlight` in `components/Markdown.tsx` |
| AI | Google Gemini API, called from the local `/api/chat` route and streamed to the page as newline-delimited JSON events |
| Storage | Local JSON files in `data/` |

## Getting started

Requirements: Windows 10 or 11, Node.js 20 or newer (tested on Node 26) with npm, and a Gemini API key from https://aistudio.google.com/apikey. The app listens on `127.0.0.1` only.

```bash
npm install
cp .env.example .env   # add your Gemini API key after API_KEY=
npm run dev
```

In PowerShell, copy the file with `Copy-Item .env.example .env`. Open http://127.0.0.1:3000 in your browser. If port 3000 is in use, run `npm run dev:3001` and open http://127.0.0.1:3001.

A production build is optional:

```bash
npm run build
npm run start
```

### Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `API_KEY` | Yes (or paste a key in Settings) | The Gemini key the local server uses for chat, the model list and the connection check. A key may start with `AQ.` (new AI Studio format) or `AIza` (older format); both work. |

You can also paste a key in **Settings → Gemini API key**. The app checks it with Gemini, keeps it on this PC in `data/secrets.json`, and uses it in place of the `.env` key. **Remove saved key** goes back to `.env`. `.env` and `data/` are in `.gitignore`; never commit them.

### Your data

Everything stays in the `data/` folder next to the app. Every file is created at runtime and ignored by Git.

- `conversations.json` holds your chats: titles, messages, the model that wrote each reply and the skills a message used.
- `skills.json` holds your skills, starting with the two examples `/tldr` and `/review`.
- `usage.json` holds the token and request log from Gemini's `usageMetadata`, plus the details of any rate-limit errors.
- `secrets.json` holds a key only if you saved one in Settings.

Copy the `data/` folder to back up or move your chats, skills and usage together.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the development server on `127.0.0.1:3000` |
| `npm run dev:3001` | Start the development server on `127.0.0.1:3001` |
| `npm run build` | Production build |
| `npm run start` | Serve the production build on `127.0.0.1:3000` |
| `npm run typecheck` | Type-check with `tsc --noEmit` |

## Project structure

```
app/
  page.tsx                 main screen
  layout.tsx               page shell, fonts (next/font), theme boot script
  globals.css              paper-and-ink tokens, components, Markdown and code styles
  motion.css               motion tokens, keyframes, theme reveal and reduced-motion rules
  icon.svg, apple-icon.png app icon and favicon (Forma dot on an ink tile)
  api/
    chat/route.ts          streamed chat replies (newline-delimited JSON events)
    models/route.ts        connection check and model list
    status/route.ts        connection status only
    key/route.ts           save or remove the local key (server-side)
    conversations/         list, save, get, rename and delete conversations
    skills/                list, add, edit and delete skills
    usage/route.ts         real usage summary
    code/, fs/             Code mode routes (kept; return 503 while Code mode is off)
components/                Studio, TopNav (with Recents and its search), ChatView (retry, edit and resend),
                           CodeView, CodeComingSoon, Composer, ModelPicker, SettingsPanel, UsagePanel,
                           SkillsPanel, FolderPicker, Markdown, Icons
lib/
  features.ts              feature switches (CODE_MODE_ENABLED = false)
  search-text.ts           Recents search: query words, matching, snippets and highlights
  store.ts                 JSON conversation store + searchable summary text
  skills.ts                skills store (data/skills.json)
  skills-shared.ts         skill types, name checks, slash parsing and prompt building (browser + server)
  usage.ts                 usage log and summary (data/usage.json)
  keys.ts                  key lookup (.env) and local key storage (data/secrets.json)
  prompts.ts               built-in Chat instructions
  providers/gemini.ts      Gemini provider (models, streaming, usage)
  providers/index.ts       provider registry
  provider-types.ts        neutral provider types
  provider-errors.ts       friendly error messages for Google's errors
  tilt.ts                  gentle pointer tilt for Settings cards (mouse only)
  use-presence.ts          keeps menus and panels mounted while they animate out
  code-agent.ts, workspace.ts   Code mode loop and safe file tools (kept for later)
data/                      created at runtime, ignored by Git
docs/                      README banner, social preview, screenshots and brand marks
```

`components/Studio.tsx` owns the settings, theme switch, panels and the active conversation. `components/ChatView.tsx` owns sending, retrying and editing messages. `components/TopNav.tsx` owns the top bar and the Recents menu, including its search. `app/globals.css` holds the look; `app/motion.css` holds the movement.

### Adding another provider later

1. Create `lib/providers/<name>.ts` that exports a `Provider` (see `lib/provider-types.ts`).
2. Register it in `lib/providers/index.ts`.
3. Add its key field to `lib/keys.ts` and its route handling in the API routes.

The UI uses only the neutral types, not Gemini-specific shapes.

### Code mode (coming soon)

Code mode is **off** in this release. Click **Code** in the top bar: the screen shows only the short “Code is coming soon.” note. There is no folder picker, no code session and no message box in that view. Old code sessions are not listed in Recents, and `/api/code/run`, `/api/code/tool` and `/api/fs/list` return HTTP 503 with `"code": "CODE_COMING_SOON"`.

The code for it is still in the repo for a later release: `components/CodeView.tsx`, `lib/code-agent.ts`, `lib/workspace.ts` and the routes under `app/api/code/` and `app/api/fs/`. To turn it on later, set `CODE_MODE_ENABLED = true` in `lib/features.ts` and restart the dev server.

## Brand

The Forma logo is the **Forma dot**: a serif F built from plain geometric blocks with a square blue period at its lower right. The F takes the text colour; the period stays Forma blue.

- On dark surfaces the F is off-white `#F5F6F7` with a light blue `#93A9FF` period.
- On light surfaces the F is ink `#0F1115` with a deep blue `#3653E6` period.
- The app icon and favicon put the off-white F and `#93A9FF` period on an ink `#0F1115` rounded tile (`rx 56` on a 256 grid).

The core palette is ink `#0F1115`, off-white `#F5F6F7`, light blue `#93A9FF`, blue `#5B7CFA` and deep blue `#3653E6`. The wordmark pairs **Forma** in Newsreader with a letter-spaced **STUDIO** in Instrument Sans.

Brand files:

- `docs/brand/forma-dot-tile.svg` and `docs/brand/forma-dot-tile-512.png` — the app icon tile
- `docs/brand/forma-dot-dark.svg` — the mark for dark surfaces (transparent)
- `docs/brand/forma-dot-light.svg` — the mark for light surfaces (transparent)
- `docs/readme-banner.png` — README banner, 1600 × 420
- `docs/social-preview.png` — social preview, 1280 × 640
- `app/icon.svg` and `app/apple-icon.png` — the icons the app serves

The screenshots in `docs/screenshots/` are 1440 × 900 and come from the running app in both themes.

## Notes

- This is a local app. It listens on `127.0.0.1` only and has no login. Do not expose it to the internet.
- Free-tier Gemini keys can hit rate limits or "service is busy" replies. Wait a moment and use Retry, or pick another model.
- A retired model for your key (for example `gemini-2.5-flash` on newer keys) shows a friendly error with Google's note; pick another model from the list.

## Status

Forma Studio is an open-source project under the MIT License. It runs on your own computer as a local app. There is no hosted version and no account.

## Links

- Repository: https://github.com/ethanhuangai/forma-studio
- Releases: https://github.com/ethanhuangai/forma-studio/releases
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- Get a Gemini API key: https://aistudio.google.com/apikey

## License

MIT. See [LICENSE](LICENSE).
