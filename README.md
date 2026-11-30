<div align="center">

<img src="icons/icon128.png" width="84" alt="Keepit icon" />

# Keepit

**Save sites into color-coded collections kept in one JSON file on your computer.**
No account, no server, no website access.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![HTML CSS JavaScript](https://img.shields.io/badge/HTML%20·%20CSS%20·%20JavaScript-no%20build%20step-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Dependencies](https://img.shields.io/badge/dependencies-0-22a06b?style=flat-square)
![Permissions](https://img.shields.io/badge/required%20permissions-3%2C%20no%20warnings-22a06b?style=flat-square)
![Tests](https://img.shields.io/badge/tests-83%20unit-22a06b?style=flat-square)

<img src="docs/images/manager-light.webp" width="880" alt="Keepit manager page, light theme" />

| Popup | Dark | Arabic (RTL) | Menu |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/popup-light.webp" width="200" alt="Popup, light" /> | <img src="docs/images/popup-dark.webp" width="200" alt="Popup, dark" /> | <img src="docs/images/popup-rtl.webp" width="200" alt="Popup, Arabic" /> | <img src="docs/images/popup-menu.webp" width="200" alt="Popup menu" /> |

<img src="docs/images/manager-dark.webp" width="430" alt="Manager, dark" /> <img src="docs/images/manager-rtl.webp" width="430" alt="Manager, Arabic" />

<sub>Screenshots come from the real extension running in Chromium with sample data.</sub>

</div>

<div dir="rtl">

## نبذة بالعربية

**Keepit** تحفظ مواقعك في مجموعات ملوّنة، وبياناتك كلها في **ملف JSON واحد على جهازك** تختاره أنت، ويُكتب كل تغيير فيه فورًا. لا حساب ولا خادم ولا اتصال شبكي.

- **ثلاثة أذونات فقط** عند التثبيت، ولا يعرض المتصفح أي تحذير لها. أيقونات المواقع وصفحة «إبقاء الوصول» اختياريتان، ويطلب المتصفح إذنهما فقط حين تشغّلهما من الإعدادات، ويمكنك سحبهما في أي وقت.
- **تصميم جديد** بهوية «قلم التظليل»: لون أصفر واحد للإجراء الأساسي، وواجهة هادئة تدعم العربية (RTL) والوضعين الفاتح والداكن.
- **خفيفة**: لا عمل في الخلفية، ولا تُوقظ الإضافة الـ service worker عند فتح النافذة ما لم تشغّل «إبقاء الوصول»، وتُرسم القوائم الطويلة على دفعات.
- **للانتقال من نسخة سابقة:** افتح صفحة الإدارة واختر «فتح ملف موجود» ثم ملفك `keepit-data.json`. الصيغة لم تتغير.

</div>

---

## What's new in 2.3.0

| | 2.2.0 | 2.3.0 |
|---|---|---|
| Required permissions | `storage`, `contextMenus`, `activeTab`, `favicon`, `offscreen`, `clipboardWrite` | `storage`, `contextMenus`, `activeTab` |
| Install-time warnings (per [Chrome's permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)) | 2: *read the icons of the websites you visit*, *modify data you copy and paste* | **none** |
| Site icons | always on, needs `favicon` | letter tiles by default; **Show site icons** in Settings asks for `favicon` when you turn it on |
| Keep file access | needs `offscreen` at install | asks for `offscreen` only when you turn it on in Settings |
| Copying collection links | `clipboardWrite` | no permission: the copy runs from your click |
| Opening a Keepit page | sends a message that wakes the service worker | sends nothing unless *Keep file access* is on |
| Long collections | every row drawn at once | 150 rows at a time, **Show more** for the rest |
| Design | green cards | new design system: ink and highlighter, one accent, no blur, no looping animation |

Measured here (headless Chrome for Testing 153, a seeded 216-site file, single runs, not a controlled benchmark):

- Opening the popup, manager and settings sent **0** messages to the service worker (2.2.0: 3) and made **0** icon requests (2.2.0: 10).
- A 1500-site collection: **5,343** DOM nodes instead of 52,740, and about 40 ms of layout and style work instead of about 650 ms.
- Page JavaScript memory for the 216-site file did **not** change: about 2.4 MB in the popup and 4.5 MB in the manager. The savings are in wake-ups, requests, the hidden page and very long lists.

## Features

- **Collections** with 7 colors (each also has its own shape, so color is never the only signal), pinning, duplicate, rename, ordering and five sort modes.
- **Sites**: add (a bare `example.com` becomes `https://example.com`), edit title, link and note, move, delete, bulk select, open all.
- **Save from anywhere**: the popup (the button names the target: *Save to Dev reading*), the right-click menu, or `Ctrl+Shift+S` / `⌘+Shift+S` (saves to the collection you used last). The toolbar badge shows ✓ or !.
- **Duplicates**: the same page (ignoring `#hash`, `www.` and tracking parameters such as `utm_*`) is never saved twice in one collection.
- **Trash** for 30 days with **Undo** after every deletion. **Import / export** of Keepit JSON (merge or replace).
- **Search** across titles, links, notes and collection names (`Ctrl+K` or `/`).
- **Save** and **Refresh** buttons (see [The Save button](#the-save-button)); **Settings** with file details, permissions, theme and language.
- **Arabic and English** with full RTL, light and dark themes, keyboard friendly, no inline scripts.

## Install

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. **Load unpacked** and choose the folder that **directly contains** `manifest.json`. Remove any older Keepit first.
3. The first time, the manager asks for the data file: **Create new file…** to start fresh (put it where you back up), or **Open existing file…** and pick your `keepit-data.json`.
4. Pin the Keepit icon. That is all.

**Second browser on the same computer** (Chrome and Edge): install Keepit there too and choose the **same file**; each browser must be pointed at it once. Requires a Chromium browser with the File System Access API, version 123 or newer. Firefox and Safari are not supported.

## Permissions

| Permission | When | Why |
|---|---|---|
| `storage` | required | theme, language, the right-click menu names, the queue of saves waiting for file access |
| `contextMenus` | required | the *Add to Keepit* menu |
| `activeTab` | required | title and link of the current tab, only when you click the icon, press the shortcut or use the menu |
| `favicon` | optional | **Settings → Permissions → Show site icons**; the browser's own icon cache, no request to any site |
| `offscreen` | optional | **Settings → Permissions → Keep file access**; a hidden page that holds the file handle (uses a little memory) |

No host permissions, no content scripts, no remote code. The file-access prompt you see when choosing the data file comes from the File System Access API and is separate from these. Turning an optional switch off takes the permission back.

## How it works

```
 you change something
        │
        ▼
 read the file ─► apply ONE operation ─► write ─► read back and check
        ▲                                           │ my change is in the file's history?
        │                                           ├─ yes: done (other windows are told at once)
        │                                           └─ no: someone replaced it, redo on top of their version
 every 10 s while a Keepit page is visible: stat the file, re-read and re-draw only when it changed
```

- **The file is the database.** `chrome.storage` only keeps per-browser preferences and a small queue of saves waiting for permission.
- **Every change is a transaction on the latest file**, never a rewrite of a stale copy, so two browsers do not overwrite each other. Operations carry their own ids, so redoing one is harmless.
- **Writes are atomic** (`createWritable()` swaps the finished file in on close). A file Keepit does not understand is never overwritten.
- **Overwrites by another browser are detected and repaired** from a short history of recent change ids (32 entries, 20 s window).
- **Nothing runs when no Keepit page is open.** The live-check timer exists only while a page is visible.

### The Save button

Every change is already written the moment you make it, so Save is a **checkpoint**: it asks for file access again if the browser took it away, reads the file as it is now and puts back any change another browser overwrote, and writes saves that were queued. It never rewrites the file from what the window remembers. The message names the file and its revision; compare it with the **File** dialog of your other browser to confirm both use the same file (the *fingerprint* there is the first 8 hex characters of a SHA-256 of the content).

### When the browser asks for file access again

Chromium drops access to a chosen file when the last extension page holding it closes, and the popup closes every time. The popup then shows **Grant access**; saves from the shortcut or right-click menu wait in a queue (badge `!`) and are written after you grant it. Choose **Allow on every visit** in the prompt if offered: it is the only choice that survives a restart. **Keep file access** (optional) holds the file handle in a hidden page so access lasts while the browser stays open. It does not survive a restart and has **not** been verified in Edge or Brave.

## The data file

Human-readable and editable by hand; files from Keepit 1.x open as-is. Unknown fields are preserved. Limits: 500 collections, 2000 sites each.

```json
{ "app": "keepit", "formatVersion": 1, "schemaVersion": 2, "revision": 41, "recent": ["4bf14c2f"],
  "collections": [{ "id": "…", "name": "Dev reading", "color": "indigo", "pinned": true,
    "items": [{ "id": "…", "url": "https://developer.mozilla.org/", "title": "MDN Web Docs", "note": "" }] }],
  "trash": [] }
```

## Project structure

```
manifest.json     MV3, 3 required + 2 optional permissions, no host permissions, strict CSP
background.js     service worker: shortcut, right-click menu, badge, keep-access page
core/             model.js (pure data), file-store.js (transactions, live refresh, repair), permissions.js,
                  keepalive.js, app.js, ui.js, ui.css (design system), dialogs.js, i18n.js, prefs.js, icons.js
popup/ manager/ settings/ offscreen/ icons/ docs/images/
tests/            Node's built-in test runner, no packages
```

## Testing

Only Node.js is needed (run here on version 22):

```bash
node --test            # 83 tests
```

| Check | Result |
|---|---|
| Unit tests: data model, simulated disk with two-browser races, permission loss, Save and Refresh, keep-alive, manifest permission policy, WCAG contrast computed from the CSS tokens (text 4.5:1, borders 3:1, both themes), both languages have the same keys, popup layout guard, stress | 83 passed (2.3.0) |
| Real Chromium with the 2.3.0 build: manifest permissions, no console errors in popup/manager/settings, save from the popup lands in the file, copy works without `clipboardWrite`, optional features off by default, **Show more**, Tab reaches rows far down a long list | passed |
| Granted-permission paths, on a copy of the build with `favicon` and `offscreen` declared as required: icon requests happen, the Settings switch starts and stops the hidden page, one message only while the option is on | passed |
| Earlier recorded runs (2.0.1 and before): 26 UI scenarios, 16 layout checks, the real toolbar popup, a 3000-save stress run | **not re-run for 2.3.0** |

**Not verified:** the native file picker, the real permission prompts (automation cannot click them, so the optional-permission *request* dialog was never exercised; the granted state was tested on a modified copy), a browser restart, Edge and Brave. The browser scenarios use the private file system (the same `FileSystemFileHandle` API).

## Security and privacy

- No network access, no analytics, no accounts. Keepit cannot read the pages you visit.
- Titles, links and notes are rendered with `textContent` only; no `innerHTML`, `eval` or inline script. Only `http` and `https` links are saved or opened, also when they arrive inside a hand-edited file.
- The file is untrusted input: every field is validated and size-limited, and `__proto__` keys cannot pollute objects.
- CSP: `script-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'`. Fonts are the system's, nothing is downloaded.

## Known limitations

- Browsers have no file-change event, so "live" means checking the file every 10 s while a Keepit page is visible (and on focus). Hidden windows catch up when you return.
- There is no lock between browsers. Simultaneous saves are repaired, but under extreme contention a save can be refused with a visible "try again" (about 3% in the artificial stress test). It is never silent.
- Not carried over from 1.17.1: Chrome bookmarks import/export, automatic snapshots (keep the file in a backed-up folder; the 30-day trash remains).
- With site icons off, sites show a colored letter. Icons saved inline by older versions still display.

## Future additions

1. Verify the permission flow and the keep-access page in real Edge and Brave, including a restart.
2. Optional bookmarks import/export.
3. Optional daily copy of the data file next to it.
4. A full virtual list if collections of more than a few thousand sites become common.

## License

MIT.
