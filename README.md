# Debait

**Nutrition facts for your feed.** Debait is a Chrome Manifest V3 extension that inspects headlines on news sites, Google Search, X, and YouTube for emotionally manipulative framing (**Rage**, **Fear**, **Envy**, or **Clean**), highlights exact trigger wording, and offers calm, fact-preserving rewrites with instant one-click restore. Debait evaluates headline wording—it is not a fact-checker.

---

## Release Status (Hackathon Freeze)

- **Branch:** `integration/resolve-pr6-conflicts`
- **Frozen extension code commit:** `01a65fc0f2f4f97cd7920da7791cb99e91fe069f`
- **Release Package:** `debait-release-01a65fc0.zip` (`521,343` bytes, POSIX `/` paths, SHA256: `720EC193D3261CD38452EDDD8E02BC770519DEE1B5C3212AA6CE4D0081CB15EA`)
- **Pinned Chrome Extension ID:** `bbklheihmdpphnggkmknbjeeogkffocl` (derived from public `manifest.key`)
- **Firebase Project:** `debait-d6d5d` (`https://debait-d6d5d.web.app/attest.html`)
- **Live Voice:** Intentionally disabled in the release build (`ENABLE_LIVE_VOICE = false`, `VOICE_ENABLED = false`).

---

## Problem & Solution

Modern feeds compete for clicks by wrapping ordinary events in outrage, false urgency, and status anxiety. Debait adds a calm, monochrome nutrition-label layer directly over your browser:

- **Inline Headline Badges:** Strictly black-and-white capsules (`Rage`, `Fear`, `Envy`, `Clean`) placed cleanly beside each headline (one badge per headline, with automatic deduplication and orphan cleanup).
- **Ingredients Card:** Clicking any badge opens a compact monochrome popover showing the bait score ring, exact trigger words copied from the headline, an **Honest | Bait** wording toggle, image sharing, and **Debait it / Show original**.
- **Floating Orb:** Draggable, resizable WebGL sphere with snappy click gestures:
  - **Single click (1×):** Toggle debait / restore originals on the current page.
  - **Double click (2×):** Open or close the floating Debait settings panel.
- **Auto-Debait (Opt-in):** Automatically rewrites flagged bait headlines as they are scored while keeping original text restorable at any time.
- **Weekly Mind Facts (Side Panel):** Local 7-day reading breakdown showing bait rate, daily trends, category mix, top bait sources, and a clearly labeled sample-week preview mode.
- **Strict Fact-Preservation Guardrails:** Every rewrite passes deterministic lexical and semantic guards (`src/engine/qualityPolicy.js`) that preserve verbatim quotations, names, acronyms, numbers, amounts, dates, durations, attribution (`say`/`says`/`said`/`report`), uncertainty (`may`/`might`/`could`), negation polarity, safety warnings (`Warning:`), and factual harm/causal claims (`harming`, `causes`). Clean headlines are never rewritten.

---

## Hybrid AI & Privacy Architecture

```mermaid
flowchart LR
  A["Webpage (Google Search, X, YouTube, News)"] --> B["Debait Content Script (src/content)"]
  B --> C["Extension Service Worker (src/background/sw.js)<br/>Privacy · Cache · Quota · Stats"]
  C --> D["MV3 Offscreen Engine (src/offscreen + src/engine)"]
  D -->|Local Only or On-Device Available| E["Gemini Nano (On-Device)<br/>Chrome Built-in AI · Serial Queue"]
  D -->|Online Hybrid Fallback| F["Firebase AI Logic / Gemini Cloud<br/>(via App Check Boundary)"]
  F -.->|Offscreen Iframe Attestation| G["Firebase Hosting: attest.html<br/>ReCaptchaEnterpriseProvider"]
  E --> H["Schema + Fact-Preservation Validation<br/>(contract.js + qualityPolicy.js)"]
  F --> H
  H --> I["Webpage UI (Badges · Cards · Orb · Mind Facts)"]
```

```text
Webpage -> Debait content script -> extension service worker/offscreen engine
        -> Gemini Nano OR Firebase AI Logic / Gemini Cloud (via App Check boundary)
        -> validated results -> webpage UI
```

### How Hybrid Cloud / On-Device Selection Works
1. **Gemini Nano On-Device (`LanguageModel`):** Uses Chrome's Built-in AI API via Firebase AI Logic (`InferenceMode.PREFER_ON_DEVICE`). Because Gemini Nano processes one prompt at a time, all on-device calls are serialized through a single queue, and model download is triggered strictly from a user click (`Turn on Debait` in the popup).
2. **Firebase AI Logic / Gemini Cloud Fallback:** When on-device Nano is unavailable, unsupported, or exceeds the hybrid timeout while online and `Local only` is OFF, the engine falls back cleanly to authenticated Gemini Cloud via Firebase AI Logic (`debait-d6d5d`). No silent mock fallback or unprotected secondary Firebase project is used (`ALLOW_BACKUP_FALLBACK = false`).
3. **Local Only Privacy Mode:** When `Local only` is enabled:
   - Headlines **never** leave the device and **never** mount the hosted App Check iframe or touch Firebase Hosting/reCAPTCHA/Cloud AI.
   - Cached cloud entries are isolated and rejected in Local Only mode (`isCacheEntryValid`, `isResultAllowedInMode`).
   - Switching to Local Only cancels in-flight cloud work and closes the previous offscreen context.
   - Sensitive sites (webmail, banking, code hosts, cloud consoles, private workspaces, AI chats, localhost dev tools) are excluded at the manifest, content-script, and service-worker boundaries.

### Firebase App Check & Hosted reCAPTCHA Enterprise Boundary
- Production cloud requests enforce Firebase App Check with **zero debug tokens** and **zero service-account credentials** in the extension bundle.
- Because Chrome MV3 extension pages (`chrome-extension://`) cannot load external reCAPTCHA scripts directly under MV3 CSP, the offscreen document lazily mounts a sandboxed iframe to `https://debait-d6d5d.web.app/attest.html` only when a cloud token is needed.
- `attest.html` uses Firebase's official `ReCaptchaEnterpriseProvider`, restricts framing with `Content-Security-Policy: frame-ancestors chrome-extension://bbklheihmdpphnggkmknbjeeogkffocl;` and `Cache-Control: no-store`, and validates both `event.origin` and `event.source` before replying to the exact allowlisted extension origin.
- **Security boundary note:** Hosted reCAPTCHA Enterprise + Firebase App Check provides abuse-mitigation attestation and origin/domain scoping for `debait-d6d5d`; it does **not** serve as cryptographic proof of an unmodified client extension binary.

---

## Chrome MV3 Architecture

| Layer | Location | Responsibility |
| --- | --- | --- |
| Content Script & Shadow UI | `src/content/` | Site adapters, headline deduplication (`dedupeHeadlines`), monochrome tags/cards/orb/panel, in-place DOM text swapping (`swapToRewrite`/`swapToOriginal`) |
| Service Worker | `src/background/sw.js` | Privacy/mode routing, `chrome.storage.local` score cache (`CACHE_VERSION = 6`), daily/weekly stats, quota/retry pacing, offscreen lifecycle |
| Offscreen Document | `src/offscreen/` | Hosts Firebase AI Logic SDK execution and lazy HTTPS `attest.html` App Check bridge |
| AI Engine & Policy | `src/engine/` | `inference.js`, `qualityPolicy.js` (`QUALITY_POLICY_VERSION = quality-classification-evidence-v5`), `contract.js`, `authPolicy.js`, `appCheckProvider.js` |
| Popup & Side Panel | `src/popup/`, `src/sidepanel/` | Monochrome toolbar popup and Weekly Mind Facts side panel |
| Hosted Attestation | `hosting/` | `attest.html` + `attestCore.js` deployed to `https://debait-d6d5d.web.app/attest.html` |
| Cloud Function (Gated) | `functions/` | App-Check-enforced ephemeral Live Voice token endpoint with Firestore transactional rate limiting (voice disabled in release) |

---

## Judge Installation (`Load unpacked`) & Troubleshooting

### Option A: Load from the Frozen Release Package
1. Unzip `debait-release-01a65fc0.zip` into a local folder (confirm `manifest.json` is directly inside that folder).
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder.
5. Verify the loaded extension ID is **`bbklheihmdpphnggkmknbjeeogkffocl`**.
6. Visit Google Search, BBC News, YouTube, or X and refresh the tab.

### Option B: Build from Source
Requires Node.js 24.12+ (tested on Node 24.x):

```bash
npm ci
npm run build
```

Then click **Load unpacked** in `chrome://extensions` and select the generated `dist/` folder.

### Troubleshooting
- **Extension shows "Cloud AI / App Check" error:** Confirm the unpacked extension ID is `bbklheihmdpphnggkmknbjeeogkffocl` (requires loading the built `dist/` / release ZIP containing `"key"` in `manifest.json`), that you are online, and that `https://debait-d6d5d.web.app/attest.html` is reachable.
- **No badges appear on an already-open tab:** Refresh the tab after loading or reloading the extension in `chrome://extensions`.
- **Gemini Nano ("Local only") unavailable:** On-device Nano requires desktop Chrome 138+ on supported hardware with sufficient storage/VRAM. Open the toolbar popup and click **Turn on Debait** (user gesture required by Chrome to initiate model download).
- **Protected sites show no orb:** Webmail, banking, GitHub/GitLab, Firebase/Cloud consoles, AI chat apps, and localhost dev tools are intentionally excluded for privacy.

---

## Verification, Testing & Known Limitations

Run the automated build, release isolation checks, and unit test suite:

```bash
npm run build
node scripts/check-release-build.js
node scripts/check-evaluation-build.js production
node scripts/check-voice-build.js
npm test
```

### Known Limitations
- **Wording analysis only:** Debait evaluates emotional presentation in headline text—not factual truth, journalism quality, or full article context.
- **Conservative rewrite gate:** If a proposed rewrite would drop quoted speech, numbers, names, attribution, uncertainty, negations, safety warnings, or alter harm/causal claims, Debait keeps the original headline rather than risking factual distortion.
- **Live Voice disabled:** Live voice transport, UI toggles, and mic capture are excluded from the production release (`ENABLE_LIVE_VOICE = false`, `VOICE_ENABLED = false`).
- **On-device Nano hardware variance:** Gemini Nano availability and latency depend heavily on host GPU/RAM and Chrome's built-in model download state.
- **Unit test timing sensitivity on Windows:** `tests/scoped-inference.test.js` (`budgets.device = 25` ms) can occasionally race Node's timer scheduling under heavy Windows CPU load; all other 457 unit tests pass deterministically.

---

## Tech Stack

- **Extension Platform:** Chrome Manifest V3, Shadow DOM UI, CSS Custom Highlight API, WebGL Orb Shader
- **Bundler & Fonts:** Vite 6, `@crxjs/vite-plugin`, `@fontsource-variable/inter`
- **AI & Security:** Firebase SDK v13 (`firebase/ai`, `firebase/app-check`), Gemini Cloud & Gemini Nano (`LanguageModel`), Hosted reCAPTCHA Enterprise (`ReCaptchaEnterpriseProvider`), Firebase Hosting
- **Testing:** Node.js built-in test runner (`node --test`), release/isolation verification scripts

---

## Contributors

- **Chisom**
- **Uket Samuel**
- **Peace Uket**
- **millio**

---

## License

Licensed under the [Apache License 2.0](LICENSE) (matches `package.json`).
