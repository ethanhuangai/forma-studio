# Forma Studio

A calm, local chat workspace that runs on your own Google AI Studio (Gemini) API key. Built for Forma by Ethan.

See [CHANGELOG.md](CHANGELOG.md) for the release record.

The look is calm and editorial: ink (`#0F1115`) and off-white (`#F5F6F7`) surfaces, hairline borders, a small radius scale for inputs, cards and the composer, and one accent family: the lighter Forma blue `#93A9FF`, with `#5B7CFA` and `#3653E6` as its deeper steps. Navigation sits at the top (there is no sidebar); recent chats live in a quiet **Recents** menu. Motion is quiet and short (150, 220 and 300 ms, 20 ms stagger, 170 ms exits) and lives in one place, `app/motion.css`: views and messages fade in, menus open from the click point, panels rise and settle, the mode and theme pills glide, and settings cards tilt slightly toward the pointer. `prefers-reduced-motion` turns all of it into plain quick fades. Three typefaces come from `next/font` (downloaded at build time, then served from this PC): **Newsreader** for the wordmark, headings, the empty state and stat numbers, **Instrument Sans** for the interface, and **IBM Plex Mono** for code, file names and numbers. Light theme works too, with the same layout.

- **Chat**: streaming replies, Markdown with code blocks, stop, rename or delete chats, saved on this PC.
- **Code**: coming soon. The Code tab shows a short "Code is coming soon." note. See [Code mode (coming soon)](#code-mode-coming-soon).
- **Model picker**: searchable list of every model your key can use. It sits inside the message box.
- **Skills**: add your own slash commands (for example `/tldr`) and call them from the message box.
- **Usage**: real token and request counts from Gemini, a 14-day chart, a breakdown by model, and the details of any rate-limit (429) errors from Google.
- **Settings**: API key, temperature, max output tokens, system prompt, dark or light theme, font size. Saved across reloads.

Your API key never reaches the browser. It is used only on the local server and sent only to `https://generativelanguage.googleapis.com`.

## Requirements

- Windows 10 or 11
- Node.js 20 or newer (tested on Node 26) with npm
- A Gemini API key from Google AI Studio: https://aistudio.google.com/apikey

## 1. Install

Open a terminal in this folder and run:

```powershell
npm install
```

## 2. Set the API key

The app reads the key from the `.env` file in this folder (variable `API_KEY`).

If `.env` does not exist yet, copy `.env.example` to `.env` and put your key in it:

```
API_KEY=your_gemini_api_key_here
```

The key may start with `AQ.` (new AI Studio format) or `AIza` (older format). Both work.
You can also paste a key in **Settings** inside the app. A saved key is checked with Gemini, then kept on this PC in `data/secrets.json`, and it replaces the `.env` key. Use **Remove saved key** to go back to `.env`.

`.env` and `data/` are in `.gitignore`. Never commit them.

## 3. Start the app

```powershell
npm run dev
```

Open http://127.0.0.1:3000 in your browser.

If port 3000 is in use, start on port 3001 instead:

```powershell
npm run dev:3001
```

Then open http://127.0.0.1:3001. For any other port: `npx next dev -H 127.0.0.1 -p 3005` (replace 3005).

Production build (optional):

```powershell
npm run build
npm run start
```

## 4. Use it

### Chat

1. Pick a model inside the message box at the bottom. The list comes from your key, and you can search it.
2. Type a message and press **Enter** (**Shift+Enter** adds a new line).
3. The reply streams in with Markdown and code blocks. Press the square button to stop.
4. Chats are saved in `data/conversations.json`. Open **Recents** in the top bar to switch chats. Hover a chat there to rename (pencil) or delete (trash) it. **New chat** starts a fresh one.

### Code mode (coming soon)

Code mode is **turned off** in this version. Click **Code** in the top bar: the screen shows only a short "Code is coming soon." note. There is no folder picker, no code session, and no message box in that view.

The code files and routes are still in the project, so Code mode can be turned back on later:

1. Open `lib/features.ts` and set `CODE_MODE_ENABLED = true`.
2. Restart the dev server.

While the switch is off:

- The Code tab shows the Coming Soon state. Old code sessions are not listed in **Recents** and do not load.
- The API routes `/api/code/run`, `/api/code/tool` and `/api/fs/list` return HTTP 503 with `{ "ok": false, "error": "Code mode is coming soon.", "code": "CODE_COMING_SOON" }`.

What is kept for later (and what it does when turned on):

- `components/CodeView.tsx`: the code workspace screen.
- `app/api/code/run/route.ts`: one code agent turn (streams steps, text and approval requests).
- `app/api/code/tool/route.ts`: runs one approved write, edit or command.
- `app/api/fs/list/route.ts`: folder browser for the workspace picker.
- `lib/code-agent.ts` and `lib/workspace.ts`: the agent loop and the safe file tools.
- When Code mode is on, `list_files` and `read_file` run right away, and `write_file`, `edit_file` and `run_command` wait for **Allow**. Paths outside the chosen folder are rejected.

### Skills (slash commands)

1. Click **Skills** in the top bar to open the Skills panel.
2. Click **Add skill**. Give it a name (lowercase, no spaces, for example `tldr`), a short description, and instructions for the model.
3. In the message box, type `/`. A menu of skills opens. Use the **arrow keys** to move, **Enter** or **Tab** to pick, and **Esc** to close.
4. After you pick a skill, a small chip shows it is active, for example `/tldr`. Type your message and press Enter. You can also type `/tldr your message` directly and send it.
5. The model gets the skill instructions with that message. Your message shows a `/tldr` chip so you can see which skill was used.

The app starts with two example skills, `/tldr` and `/review`. You can edit or delete them. Skills are saved in `data/skills.json`.

### Usage

Click **Usage** in the top bar to open the Usage panel. It shows only real data from this PC:

- Tokens and requests for **today**, **this week** (since Monday) and **this month**.
- All-time totals, a **last 14 days** bar chart, a breakdown by model, and the 12 most recent requests.
- **Rate limits**: Google sets the limits for your key, and they depend on your key's tier. The app cannot read your tier from the API, so it does not show tier numbers. When Gemini returns a rate-limit error (429), the panel shows Google's own details: the message, the retry delay, and the quota name and value.

Token counts come from Gemini's `usageMetadata` in each response and are saved in `data/usage.json`.

### Settings

Click **Settings** in the top bar:

| Setting | What it does |
| --- | --- |
| Connection status | Shows if the key works, where it comes from (`.env` or this PC), and how many models are available. |
| Gemini API key | Paste a key to save and use it on this PC. |
| Temperature | 0 to 2. Lower is more focused, higher is more varied. Default 0.7. |
| Max output tokens | Longest reply the model may write. 256 to 65,536. Default 8192. |
| System prompt | Extra instructions added to the built-in Chat instructions. |
| Theme | Dark (default) or Light. |
| Font size | 13 to 19 px. |

Settings are saved in your browser's local storage for this address.

## Models

The app asks Gemini for the models your key can use and shows the general Gemini text models first. `gemini-3.5-flash-lite` is the default because it is fast and widely available.

Some models in the list may be retired by Google for newer keys (for example `gemini-2.5-flash` returns "no longer available to new users"). If you pick one of those, the app shows a friendly error with Google's note. Pick another model from the list.

Free-tier keys can hit rate limits or "high demand" (503) messages. Wait a moment and try again, or pick another model.

## Problems and fixes

- **"No API key found"**: add `API_KEY=...` to `.env` and restart `npm run dev`, or paste the key in Settings.
- **"This API key is not valid"**: check the key in `.env` or paste a new one in Settings. Keys from https://aistudio.google.com/apikey work.
- **"The model service is busy"** or **"rate limit"**: wait a few seconds and try again, or choose another model.
- **Port 3000 already in use**: run `npm run dev:3001` and open http://127.0.0.1:3001.
- **Nothing happens on Save in Settings**: make sure the terminal that runs `npm run dev` is still open.

## Project layout

```
app/
  page.tsx                 main screen
  layout.tsx               page shell, fonts (next/font), theme boot script
  globals.css              theme tokens, components, Markdown and syntax styles
  motion.css               motion tokens, keyframes and reduced-motion rules
  api/
    models/route.ts        connection check + model list
    status/route.ts        connection status only
    key/route.ts           save or remove the local key (server-side)
    chat/route.ts          streaming chat replies
    code/run/route.ts      code agent turn (kept; returns 503 while Code mode is off)
    code/tool/route.ts     runs one approved write/edit/command (kept; 503 while off)
    conversations/         list, save, get, rename, delete conversations
    skills/                list, add, edit, delete skills
    usage/route.ts         real usage summary
    fs/list/route.ts       folder browser for the workspace picker (kept; 503 while off)
components/                UI: Studio, TopNav, ChatView, CodeView, CodeComingSoon, Composer,
                           SettingsPanel, UsagePanel, SkillsPanel, ModelPicker, FolderPicker, Markdown
lib/
  features.ts              feature switches (CODE_MODE_ENABLED)
  providers/gemini.ts      Gemini provider (models + streaming + tool calls + usage)
  providers/index.ts       provider registry (ready for OpenAI, Anthropic, etc.)
  provider-types.ts        neutral provider types
  code-agent.ts            code-mode loop (tools, approvals, steps) (kept for later)
  workspace.ts             safe file tools and command runner (kept for later)
  store.ts                 JSON conversation store
  skills.ts                skills store (data/skills.json)
  skills-shared.ts         skill types, name checks, slash parsing (browser + server)
  usage.ts                 usage log and summary (data/usage.json)
  keys.ts                  key lookup and local key storage
data/                      created at runtime, gitignored
```

### Adding another provider later

1. Create `lib/providers/<name>.ts` that exports a `Provider` (see `lib/provider-types.ts`).
2. Register it in `lib/providers/index.ts`.
3. Add its key field to `lib/keys.ts` and its route handling in the API routes.

The UI and the code agent use only the neutral types, not Gemini-specific shapes.

## Notes

- This is a local app. It listens on `127.0.0.1` only and has no login. Do not expose it to the internet.
- Conversations, skills and the usage log are stored as plain JSON on this PC in `data/`.
- Code mode is off in this version. If you turn it on later, it runs commands with your Windows user rights inside the chosen folder, so review the command in the approval card before you click **Allow**.

## License

MIT. See [LICENSE](LICENSE).
