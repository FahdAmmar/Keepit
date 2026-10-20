<div align="center">

<img src="icons/icon128.png" width="96" height="96" alt="Keepit logo" />

# Keepit

**Save your favorite sites into organized, color-coded collections — instantly, with no account and no external server.**

[![Version](https://img.shields.io/badge/version-1.17.1-6f5bef?style=for-the-badge)](CHANGELOG.md)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![License](https://img.shields.io/badge/license-MIT-22a06b?style=for-the-badge)](#-license)
[![CI](https://img.shields.io/github/actions/workflow/status/FahdAmmar/Keepit/ci.yml?style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/FahdAmmar/Keepit/actions/workflows/ci.yml)

<br />

<img src="docs/images/hero.png" alt="Keepit: the options page in the light theme and the popup in the dark theme" width="900" />

<br />

[Features](#-features) ·
[Screenshots](#-screenshots) ·
[Tech stack](#-tech-stack) ·
[Installation](#-installation) ·
[Development](#-development) ·
[Privacy](#-privacy-and-permissions)

</div>

---

## 📖 Overview

**Keepit** is a browser extension for saving and organizing favorite websites into **color-coded collections**, instead of a long, unorganized bookmarks list. Everything is stored **locally on your own device**: no account, no sign-in, no external server.

- **Fast to save:** one click, a right-click, or `Ctrl+Shift+S`.
- **Easy to organize:** colors, pinning, notes, drag-and-drop ordering, bulk actions.
- **Hard to lose:** 30-day trash, automatic snapshots, JSON and bookmarks import/export, optional two-way sync with a local folder.
- **Light on the browser:** about 117 KB zipped, 16 files, and the popup loads 4 files.

<details>
<summary><b>🇸🇦 نبذة بالعربية</b></summary>

<div dir="rtl">

**Keepit** إضافة للمتصفح تحفظ مواقعك المفضلة في **تصنيفات ملوّنة** ومنظّمة بدل قائمة إشارات مرجعية طويلة. كل بياناتك تبقى **على جهازك فقط**: بلا حساب ولا خادم خارجي.

- حفظ سريع بنقرة واحدة أو بالقائمة السياقية أو بالاختصار `Ctrl+Shift+S`.
- تنظيم بالألوان والتثبيت والملاحظات والسحب والإفلات.
- حماية من الفقد: سلة محذوفات لمدة 30 يومًا، ونسخ احتياطية تلقائية، واستيراد وتصدير، ومزامنة اختيارية مع مجلد على جهازك.
- واجهة ثنائية اللغة (العربية والإنجليزية) بدعم كامل للكتابة من اليمين إلى اليسار، ووضعان فاتح وداكن.

</div>

</details>

---

## 📸 Screenshots

### Quick save popup

<div align="center">

| Light | Dark | Arabic (RTL) |
|:---:|:---:|:---:|
| <img src="docs/images/popup-light.png" width="260" alt="Keepit popup in the light theme" /> | <img src="docs/images/popup-dark.png" width="260" alt="Keepit popup in the dark theme" /> | <img src="docs/images/popup-rtl.png" width="260" alt="Keepit popup in Arabic with right-to-left layout" /> |

</div>

### Manage your collections

<div align="center">

<img src="docs/images/options-light.png" width="860" alt="Options page in the light theme with the collections sidebar and saved sites" />

<sub>Light theme</sub>

<br />

<img src="docs/images/options-dark.png" width="860" alt="Options page in the dark theme with the collections sidebar and saved sites" />

<sub>Dark theme</sub>

</div>

### A safety net: backups and trash

<div align="center">

| Automatic backups | Trash with restore |
|:---:|:---:|
| <img src="docs/images/backups.png" width="400" alt="Backups panel listing automatic and manual snapshots" /> | <img src="docs/images/trash.png" width="400" alt="Trash panel listing deleted sites and a deleted collection" /> |

</div>

> The screenshots use sample data. The collections sidebar is resizable; it is shown wider here so collection names are fully visible. All screenshots show the v2 interface.

---

## ✨ Features

### 🗂️ Visual organization
- Color-coded collections (Indigo, Sky, Violet, Emerald, Amber, Rose, Slate); pin important ones to the top.
- Reorder collections by drag-and-drop or by typing a position number.
- Duplicate a whole collection, add notes to sites, and move a site to another collection in one click.
- Sites already saved in another collection are flagged before you save them twice.
- Search across everything. Matching a **collection name** surfaces the whole collection, not only sites whose title, URL, or note match.

### ⚡ Save from anywhere
- **One click** from the popup to save the current tab.
- **Right-click context menu** on any page or link.
- **Keyboard shortcut:** `Ctrl+Shift+S` (`⌘+Shift+S` on macOS).

### 💾 Import, export and bookmarks bridge
- Export all collections to one JSON file; import it back as a **merge** or a full **replace**.
- Import any Chrome bookmarks folder (sub-folders become collections, always as a safe merge).
- Export a collection into a `Keepit` bookmarks folder without ever creating duplicate bookmarks.
- Import or export a standard **Netscape Bookmark File** (`.html`) that every major browser can read.

### 🔄 Two-way local file sync (no cloud)
- Every change is saved to a JSON file in a folder you choose on your own device.
- Other browsers on the same machine pointing at the same folder pull the changes automatically.
- Two merge modes: **Merge** (never deletes anything) or **Replace** (also propagates deletions).
- Details: [`local-sync/README.md`](local-sync/README.md).

### 🗑️ Trash and instant undo
- Deleted collections and sites stay in the trash for **30 days**; restore or delete them for good at any time.
- A live **Undo** toast appears right after every deletion.

### 🕰️ Automatic backups (snapshots)
- Periodic full snapshots protect you from edits (renames, colors, notes), not only deletions.
- Tiered retention keeps recent snapshots, then one per day, so history stays useful without growing forever.
- Restore with a safe merge or a full replace, or download any snapshot as JSON. Automatic snapshots pause by themselves when local storage is nearly full, so they never crowd out your data.

### 🎨 A comfortable experience
- Light and dark themes that follow your OS preference.
- Arabic and English interface with full RTL/LTR support and no flicker when switching.
- **Interface v2:** search sits on top of the popup; the save card offers one-tap chips for your two most recently used collections (plus a "more" chip with the full list); an **All / Pinned** filter, a slim colour fin on every collection row, and a sticky *New collection* button. Language, theme and refresh live in a keyboard-friendly `⋯` menu, which also shows whether local sync is healthy (a small dot on the button: green when working, amber after a failed sync).
- **Undo after saving:** the confirmation toast carries an *Undo* button. If the page is already saved, the card shows where it lives with *Move* and *Remove* actions instead of a disabled button. Undo is still an ordinary deletion, so the page stays recoverable from the trash for 30 days.
- `Ctrl+K` (`⌘K` on macOS) or `/` jumps to the search box in both the popup and the options page.
- One design-token file (`shared/design-tokens.css`) drives both the popup and the options page, so colours, radii and shadows change in one place.

---

## 🧰 Tech Stack

No frontend framework: plain modern JavaScript and the platform's own APIs keep the extension small and fast.

<div align="center">

| | Technologies |
|:---|:---|
| **Extension platform** | ![Manifest V3](https://img.shields.io/badge/-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white) ![Service Worker](https://img.shields.io/badge/-Service%20Worker-F7A400?style=flat-square&logo=googlechrome&logoColor=white) ![Offscreen Documents](https://img.shields.io/badge/-Offscreen%20Documents-34A853?style=flat-square&logo=googlechrome&logoColor=white) ![chrome.alarms](https://img.shields.io/badge/-chrome.alarms-4285F4?style=flat-square&logo=googlechrome&logoColor=white) ![chrome.bookmarks](https://img.shields.io/badge/-chrome.bookmarks-4285F4?style=flat-square&logo=googlechrome&logoColor=white) |
| **Front end** | ![JavaScript](https://img.shields.io/badge/-JavaScript%20(ES%20modules)-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![HTML5](https://img.shields.io/badge/-HTML5-E34F26?style=flat-square&logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/-CSS3%20(variables%2C%20light%2Fdark%2C%20RTL)-1572B6?style=flat-square&logo=css3&logoColor=white) |
| **Storage and files** | ![chrome.storage](https://img.shields.io/badge/-chrome.storage.local-4285F4?style=flat-square&logo=googlechrome&logoColor=white) ![IndexedDB](https://img.shields.io/badge/-IndexedDB-FF9800?style=flat-square) ![File System Access API](https://img.shields.io/badge/-File%20System%20Access%20API-34A853?style=flat-square) ![JSON](https://img.shields.io/badge/-JSON-000000?style=flat-square&logo=json&logoColor=white) |
| **Build and quality** | ![Node.js](https://img.shields.io/badge/-Node.js-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white) ![esbuild](https://img.shields.io/badge/-esbuild-FFCF00?style=flat-square&logo=esbuild&logoColor=black) ![PostCSS](https://img.shields.io/badge/-PostCSS-DD3A0A?style=flat-square&logo=postcss&logoColor=white) ![Vitest](https://img.shields.io/badge/-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white) ![TypeScript](https://img.shields.io/badge/-TypeScript%20(JSDoc%20type--check)-3178C6?style=flat-square&logo=typescript&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/-GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white) |

</div>

### Lightweight by design

- The `npm run build` package is **about 117 KB zipped (16 files)**; the build fails if it grows past its size budget.
- Each page loads **4 files** (HTML, `early.js`, `app.js`, `app.css`); the service worker is a single file.
- Site icons are read from Chrome's local favicon cache instead of being requested from every saved site.
- The sync alarm exists only while local sync is enabled, and the hidden sync document is closed as soon as its work is done.

---

## 🚀 Installation

**Recommended: the lean build**

1. Run `npm install && npm run build`.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/extension` folder (the same package is also zipped as `dist/keepit-<version>.zip`).
4. Pin the Keepit icon to your toolbar.

**Alternative:** load the repository folder itself with **Load unpacked**. It works as-is, but carries dev files and loads dozens of small files per page.

### ⌨️ Keyboard shortcut

| Shortcut | Action |
|---|---|
| `Ctrl + Shift + S` (Windows / Linux) | Save the current tab |
| `⌘ + Shift + S` (macOS) | Save the current tab |

You can change it at `chrome://extensions/shortcuts`.

### 🌐 Browser compatibility

| Browser | Core features | Local sync |
|---|:---:|:---:|
| ![Chrome](https://img.shields.io/badge/-Chrome-4285F4?style=flat-square&logo=googlechrome&logoColor=white) | ✅ | ✅ |
| ![Edge](https://img.shields.io/badge/-Edge-0078D7?style=flat-square&logo=microsoftedge&logoColor=white) | ✅ | ✅ |
| ![Brave](https://img.shields.io/badge/-Brave-FB542B?style=flat-square&logo=brave&logoColor=white) | ✅ | ⚠️ requires enabling `brave://flags/#file-system-access-api`, and may still not work inside extension pages on some versions |
| ![Opera](https://img.shields.io/badge/-Opera-FF1B2D?style=flat-square&logo=opera&logoColor=white) | ✅ | ✅ |
| ![Firefox](https://img.shields.io/badge/-Firefox-FF7139?style=flat-square&logo=firefoxbrowser&logoColor=white) | ❌ | ❌ |

Core features work in any Manifest V3 browser. **Local sync** also needs the File System Access API.

---

## 🧪 Development

The source tree runs as-is in Chrome (native ES modules and classic scripts). `npm run build` additionally produces the lean package in `dist/`: each page becomes `early.js` + `app.js` + `app.css`, the service worker one file, unreachable CSS rules are dropped, and tests, docs, and dev files are left out. All tooling is **dev-time only**.

```bash
npm install                # once
npm run typecheck          # tsc --noEmit over JSDoc annotations (tsconfig.json + types.d.ts)
npm run test               # Vitest + jsdom
npm run validate-manifest  # manifest structure + every referenced file exists
npm run build              # lean package in dist/ (folder + zip) with a size budget
npm run ci                 # everything above, in order; same as .github/workflows/ci.yml
```

Type-checking uses a gradual-typing config (`noImplicitAny: false`). It still catches real type mismatches and documents the shape of every `chrome.storage.local.get()` read in `types.d.ts`.

`background/index.js`, `popup/main.js`, and `options/main.js` are esbuild output (the original sources are not in this repository), so they are excluded from type-checking. Every feature added after v1.5.0 is a separate module instead of an edit to those files (see [`local-sync/README.md`](local-sync/README.md)). The v2 interface redesign is the exception: it edited `popup/main.js` directly (header menu, save chips, saved state, undo toast, sync status, collection rows, All / Pinned filter, footer) and added a `data-tab-color` attribute plus the search shortcut in `options/main.js`. `popup/popup-ui.test.js` and `trash/undo-toast.test.js` cover those changes.

### 📁 Project structure

```
keepit/
├── manifest.json            # Extension configuration and permissions
├── background/              # Service worker: service-worker.js (entry), index.js (core),
│                            #   plus local-sync-sw/, trash-sw/, snapshots-sw/ features
├── popup/                   # Popup window (quick save); redesign.css holds the v2 layout
├── options/                 # Options page (collections + sync / trash / backups / bookmarks panels)
├── offscreen/               # Hidden document used for sync file operations
├── quick-add-preview/       # Saved-sites list under the popup's quick-add card
├── local-sync/              # Local sync logic (read / write / merge)
├── trash/                   # Trash store, i18n, undo toast
├── snapshots/               # Automatic backups store and i18n
├── bookmarks-bridge/        # Chrome bookmarks and Netscape HTML import/export
├── item-manager/            # Multi-select, bulk actions, reorder
├── shared/                  # Theme, locale, design tokens, de-duplication, dialogs, i18n engine, utilities
├── icons/                   # Extension icons
├── scripts/                 # build.js, validate-manifest.js, check-integrity.js
├── docs/images/             # README screenshots (not shipped in the package)
└── .github/workflows/       # CI
```

---

## 🔐 Privacy and permissions

Keepit collects no data and sends nothing to any server. Everything you save stays in your browser's `chrome.storage.local`, and optional local sync only writes to a folder you chose on your own device. The sync folder handle is kept in the extension's own IndexedDB.

| Permission | Why it is needed |
|---|---|
| `storage` | Save collections and settings on your device |
| `activeTab` | Read the current tab's title and URL when you click save |
| `contextMenus` | The right-click "save" actions |
| `bookmarks` | The Chrome bookmarks bridge; used only when you click import or export |
| `favicon` | Show site icons from Chrome's local cache instead of requesting them from each site |
| `alarms` | Periodic sync check (only while sync is enabled) and trash cleanup |
| `offscreen` | A hidden document to read and write the sync file |

There are **no host permissions**: Keepit cannot read the pages you visit. See [`SECURITY.md`](SECURITY.md) for the full threat model and [`CHANGELOG.md`](CHANGELOG.md) for what changed in each release.

---

## 📄 License

MIT: use it, modify it, and share it freely.

<div align="center">

Made with care for Chromium-based browsers 💙

</div>
