<div align="center">

<img src="icons/icon128.png" width="84" height="84" alt="Keepit logo" />

# Keepit 2

**Save sites into color-coded collections. Everything lives in one JSON file on your computer, written the moment you change anything, and shown live in every browser that opens the same file.**

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![HTML CSS JavaScript](https://img.shields.io/badge/HTML%20·%20CSS%20·%20JavaScript-no%20build%20step-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Dependencies](https://img.shields.io/badge/dependencies-0-22a06b?style=flat-square)
![Tests](https://img.shields.io/badge/tests-64%20unit-22a06b?style=flat-square)

<img src="docs/images/manager-light.webp" width="880" alt="Keepit manager page, light theme" />

</div>

<div dir="rtl">

## نبذة بالعربية

**Keepit** تحفظ مواقعك في مجموعات ملوّنة، وبياناتك كلها في **ملف JSON واحد على جهازك** تختاره أنت. كل إضافة أو تعديل أو حذف أو تثبيت أو نقل أو ترتيب يُكتب في الملف **فورًا**، ومن يفتح نفس الملف من متصفح آخر على الجهاز نفسه يرى التغيير خلال أقل من ثانية تقريبًا.

- **زر الحفظ** (أيقونة قرص مرن في النافذة المنبثقة وفي شريط صفحة الإدارة): يتأكد أن الملف على القرص يحوي كل تغييراتك، ويعرض اسم الملف ورقم النسخة، ويطلب الإذن من جديد إن سحبه المتصفح، ويكتب أي حفظ كان ينتظر الإذن. لا يعيد كتابة الملف من ذاكرة النافذة، فلا يمكن أن يمسح تعديلات أحدثها متصفح آخر.
- **زر التحديث** (أيقونة الأسهم الدائرية بجانب الحفظ): يقرأ ملف JSON من جديد فورًا ويعرض ما فيه فعلًا، دون أن يكتب شيئًا.
- **صفحة الإعدادات** (القائمة ← الإعدادات): اختيار ملف بيانات آخر أو إنشاء جديد، ومعرفة الملف المستخدم، وتشغيل أو إيقاف صفحة إبقاء الوصول إلى الملف، والمظهر واللغة. اختيار ملف آخر لا يحذف القديم.
- **الإذن في كل مرة**: المتصفح ينسى الوصول إلى الملف حين تُغلق آخر صفحة من الإضافة، والنافذة المنبثقة تُغلق كل مرة. أضفت صفحة مخفية تُبقي الملف مفتوحًا فيبقى الإذن ما دام المتصفح يعمل. لم تُجرَّب في Edge أو Brave فعليًا، ولا تبقى بعد إعادة تشغيل المتصفح.
- **للتأكد أن المتصفحين يقرآن الملف نفسه**: افتح نافذة «الملف» (اضغط شارة الحالة في الشريط العلوي) في كل متصفح وقارن «البصمة» ووقت «تغيّر الملف». نفس البصمة تعني نفس المحتوى تمامًا، واختلافها بعد تعديل في متصفح واحد يعني أن المتصفحين على ملفين مختلفين.
- لا `node_modules` ولا أداة بناء: المجلد نفسه هو الإضافة (HTML وCSS وJavaScript فقط).
- لا حساب ولا خادم ولا اتصال شبكي، ولا صلاحيات مواقع (`host_permissions` فارغة).
- لا شيء يعمل في الخلفية: لا منبّهات ولا مستند خفي. الفحص اللحظي يعمل فقط وأنت تنظر إلى نافذة Keepit.
- إذا سحب المتصفح إذن الملف (يحدث عادةً بعد إعادة التشغيل) تظهر في النافذة المنبثقة بطاقة بزر واحد «منح الإذن»، وأي حفظ يحدث وقتها يُحفظ في طابور ويُكتب فور منح الإذن.
- **للانتقال من النسخة القديمة:** افتح صفحة الإدارة واختر «فتح ملف موجود» ثم ملفك الحالي `keepit-data.json`. الصيغة متوافقة، وجُرّب ذلك على ملف حقيقي فيه 27 مجموعة و222 موقعًا بلا فقد أي حقل.

</div>

---

## Why this version exists

Version 1.17.1 kept its data in `chrome.storage` and mirrored it to a file every 5 minutes through a hidden offscreen document, with an `alarms` permission and a build step (212 npm packages) to produce a small package. Keepit 2 turns that around:

| | Keepit 1.17.1 | Keepit 2 |
|---|---|---|
| Source of truth | `chrome.storage.local` | **the JSON file** |
| Writing to the file | debounced, from a hidden offscreen page | **immediately, per change** |
| Seeing another browser's change | periodic pull (5 min) or on opening a page | **live, about 0.5 to 1 s while a Keepit page is visible** |
| Permissions | storage, alarms, offscreen, contextMenus, bookmarks, activeTab, favicon | storage, contextMenus, activeTab, favicon, offscreen (only for the optional keep-access page, see below) |
| Background work | alarm + offscreen document that mirrored the data | none that touches your data: the service worker wakes for the shortcut and the right-click menu, and an optional hidden page only holds the file handle open so the browser keeps file access (switch in Settings) |
| To get a small package | `npm install` (212 packages) then `npm run build` → 123 KB zip | **nothing to build**: 22 files, 182 KB (about 62 KB zipped), loaded as-is |

## Features

- **Collections** with 7 colors (each also has its own shape, so color is never the only signal), pinning, duplicate, rename, drag-and-drop ordering and five sort modes.
- **Sites**: add (a bare `example.com` becomes `https://example.com`), edit title, link and note, move, delete, bulk select to move or delete, open all.
- **Save from anywhere**: the popup, the right-click menu (*Add to Keepit*, pinned collections first) or `Ctrl+Shift+S` / `⌘+Shift+S` (saves to the collection you used last). The toolbar badge shows ✓ when saved and ! when something needs attention.
- **Duplicates**: the same page (ignoring `#hash`, `www.` and tracking parameters such as `utm_*`, `fbclid`) is never saved twice in one collection, and the popup tells you where a page is already saved.
- **Trash** for 30 days with one-click **Undo** after every deletion. Replacing everything on import is also recoverable (the old collections go to the trash).
- **Import / export** of Keepit JSON (merge, or replace).
- **Refresh button** (circular-arrows icon next to Save, and in Settings): reads the JSON file again right now and shows exactly what is in it, including a change another browser made a moment ago or an edit you made by hand. It writes nothing, except saves that were waiting for file access.
- **Settings page** (menu → Settings): choose another data file or create a new one, see which file is in use with its version, last-change time, size and fingerprint, refresh, unlink, grant access again, switch the keep-access page on or off, and set theme and language. Choosing another file never deletes the old one.
- **Save button** (floppy-disk icon in the popup header and in the manager's top bar): confirms that the file on disk holds every change, shows the file name and revision, asks for file access again if the browser took it away, and writes any save that was waiting for that access. It never rewrites the file from what the window remembers, so it cannot overwrite another browser's newer edits. See [The Save button](#the-save-button).
- **Search** across titles, links, notes and collection names (`Ctrl+K` or `/`).
- **Arabic and English** with full RTL, light and dark themes, keyboard friendly, no inline scripts.

<div align="center">

| Popup, light | Popup, dark | Popup, Arabic (RTL) |
|:---:|:---:|:---:|
| <img src="docs/images/popup-light.webp" width="250" alt="Popup, light" /> | <img src="docs/images/popup-dark.webp" width="250" alt="Popup, dark" /> | <img src="docs/images/popup-rtl.webp" width="250" alt="Popup, Arabic" /> |

<img src="docs/images/manager-dark.webp" width="430" alt="Manager, dark" /> <img src="docs/images/manager-rtl.webp" width="430" alt="Manager, Arabic" />

<sub>Screenshots were taken from the real extension running in Chromium with sample data.</sub>

</div>

## Install

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. **Load unpacked** and choose the folder that **directly contains** `manifest.json` (after unzipping, that is the inner `keepit` folder, not the folder above it). Remove any older Keepit first.
3. The first time, the manager page asks you to choose the data file:
   - **Open existing file…** and pick your current `keepit-data.json`, or
   - **Create new file…** to start fresh (put it somewhere you back up, or in a folder your sync tool already watches).
4. Pin the Keepit icon. That is all.

**Second browser on the same computer** (for example Chrome and Edge): install Keepit there too and choose the **same file**. Browsers cannot share file access with each other, so each one must be pointed at the file once.

Requires a Chromium browser with the File System Access API, version 123 or newer. Firefox and Safari are not supported.

## How it works

```
 you change something
        │
        ▼
 read the file ─► apply ONE operation ─► write ─► read back and check
        ▲                                           │ my change is in the file's history?
        │                                           ├─ yes: done (the other windows are told at once)
        │                                           └─ no: someone replaced it, redo on top of their version
 every 0.5 s while a Keepit page is visible: stat the file (size + modified time),
 and re-read and re-draw only when it changed
```

- **The file is the database.** There is no copy in `chrome.storage` (it only keeps per-browser preferences, the right-click menu names and a small queue of saves waiting for permission). The file handle is stored in the extension's IndexedDB.
- **Every change is a transaction on the latest file**, never a rewrite of a stale copy, so editing in two browsers does not overwrite each other. Operations are idempotent (they carry their own ids), which makes redoing one harmless.
- **Writes are atomic.** `createWritable()` swaps the finished file in on close, so a crash cannot leave half a JSON file.
- **Overwrites by another browser are detected and repaired.** The file keeps a short history of recent change ids (`recent`, 32 entries). If a change you saved a moment ago is missing from it, another browser replaced it in the same instant and your change is applied again (within 20 s). Details and measured results are in [Testing](#testing).
- **A file Keepit does not understand is never overwritten**: invalid JSON, a foreign JSON file, or a file from a newer schema are reported and left untouched. Fix the file and Keepit recovers by itself.
- **Nothing runs when no Keepit page is open.** The polling timer exists only while the popup or manager is visible and stops when it is hidden. Other windows of the same browser learn about a save instantly through a `BroadcastChannel`.

### The Save button

Every change is already written to the file the moment you make it, so the Save button is a **checkpoint**, not a flush of unsaved work. One click does this, in order:

1. If the browser took file access away, it asks again (this needs your click, which is why it is a button).
2. It reads the file as it is **now** and puts back any change of yours that another browser overwrote in the same instant. It writes only if something was missing, so pressing it with nothing to do does not touch the file.
3. It writes the saves that were queued while access was missing (shortcut or right-click saves, badge `!`).

The message afterwards names the file and its revision number (for example *Saved to keepit-data.json · revision 41*). If the same revision number does not appear in your other browser's **File** dialog, that browser is pointed at a different file. If access is still refused, the message says how many changes are still waiting, and nothing is discarded.

### Checking that two browsers use the same file

A browser extension cannot see a file's full path, so each browser is linked by you choosing a file, and two browsers can silently end up on two different files with the same name (for example `Downloads\keepit-data.json` in one and `Documents\keepit-data.json` in the other). When that happens a change in one browser never reaches the other. To check, open **File** in the manager (click the status pill in the top bar) in both browsers. The card shows one line:

`Keepit 2.2.0 · file changed Oct 29, 2026, 2:13:20 PM · 38.0 KB · fingerprint 8a95d4c1`

- **Same fingerprint** in both browsers: they hold identical content.
- **Different fingerprint, or a different "file changed" time, after a change in one browser**: they are not reading the same file. Choose the same file in both (**Open existing file**) and search the disk for other copies of `keepit-data*.json`.
- **A different Keepit version**: one browser is still running another build; the version is also listed on the browser's extensions page.

The fingerprint is the first eight hex characters of a SHA-256 of the content (collections, trash, sort mode), so it is the same in every browser for the same content and changes with any edit, including a rename that keeps the same length.

### When the browser asks for permission again

Browsers do not keep access to a file forever by default. When access is gone, the popup shows **Allow Keepit to use your file** with a single **Grant access** button, and the manager shows the same. While access is missing, saves from the shortcut or the right-click menu are queued (the badge shows `!`) and written as soon as you grant access.

Chrome 122 and newer can offer **Allow on every visit** in that prompt, which keeps the access across restarts. Chrome [documents this for web pages](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api); it does not describe extension pages, so check on your own browser that the choice sticks.

#### Why the popup used to ask every time, and what Keepit 2.2 does about it

Chrome documents that access to a chosen file lasts until the last page of the origin that holds it is closed. The popup is a page that exists only while it is open, so closing it ended the access and the next opening asked again. Keepit 2.2 adds an optional hidden page (an offscreen document, the `offscreen` permission) that does nothing except hold the file handle open. While that page exists, the access granted in the popup is still there the next time the popup opens. It is on by default and can be switched off in **Settings → File access**.

What this does **not** do, and what has **not** been verified:

- It does not survive restarting the browser. Only **Allow on every visit** does, and only if your browser offers it for extension pages. After a restart you grant access once, then not again until the next restart.
- It was **not tested in a real Edge or Brave** (see the testing note below). It relies on how Chromium treats open pages and file handles, which the documentation does not spell out for extensions. To test it: grant access in the popup, close the popup, open it again. If it still asks, switch the setting off and on, and report the browser and version.
- If it does not hold on your browsers, the only way to avoid file prompts completely is a small helper program installed on the computer (Native Messaging). That is a larger change with its own install steps for each browser and is not part of Keepit 2.2.

## The data file

Human-readable and editable by hand. Files written by Keepit 1.x (no ids) open as-is; ids are derived deterministically, so two browsers agree on them before anything is saved.

```json
{
  "app": "keepit",
  "formatVersion": 1,
  "schemaVersion": 2,
  "revision": 41,
  "writerId": "…",
  "updatedAt": 1790000000000,
  "recent": ["4bf14c2f", "…"],
  "collectionView": "manual",
  "collections": [
    {
      "id": "…", "name": "Dev reading", "color": "indigo", "pinned": true, "createdAt": 1790000000000,
      "items": [{ "id": "…", "url": "https://developer.mozilla.org/", "title": "MDN Web Docs", "note": "optional", "createdAt": 1790000000000 }]
    }
  ],
  "trash": []
}
```

Unknown fields are preserved on save. Collections are limited to 500 and sites per collection to 2000.

## Project structure

```
keepit/
├── manifest.json        # MV3, 5 permissions, no host permissions, strict CSP
├── background.js        # service worker: shortcut, right-click menu, badge, starts/stops the keep-access page
├── core/
│   ├── model.js         # pure data model: parse, validate, serialize, every operation (no DOM, no chrome.*)
│   ├── file-store.js    # the file: transactions, live refresh, permission, overwrite repair, save queue, Save checkpoint
│   ├── file-buttons.js  # the Refresh and Save icon buttons shared by the popup and the manager
│   ├── file-actions.js  # choose/create the file and the file details line (manager and settings)
│   ├── keepalive.js     # start/stop the hidden keep-access page (requested by pages, applied by the worker)
│   ├── app.js  prefs.js  i18n.js  ui.js  dialogs.js  icons.js  boot.js  ui.css
├── popup/               # quick save + browse
├── manager/             # full management page (options page, opens in a tab)
├── settings/            # settings page: data file, file access, appearance and language
├── offscreen/           # the hidden keep-access page (holds the file handle, does nothing else)
├── icons/  docs/images/
└── tests/               # Node's built-in test runner, no packages
```

## Testing

No installation is needed, only Node.js (run here on version 22; the tests use Node's built-in runner):

```bash
node --test tests/*.test.js   # 64 tests: data model, two-browser races, permission loss, Save checkpoint, Refresh, keep-alive, translations, popup layout guard, stress
```

What the automated checks cover. The unit-test row was re-run for 2.2.0. The Chromium, layout and toolbar-popup rows, and the large stress run, are the results recorded for 2.0.1 and were **not** re-run after the Save and Refresh buttons, the file details, the Settings page and the keep-access page were added (the smaller stress test inside `node --test` did pass). The buttons, the file details and the Settings page were only exercised in a simulated DOM, and the keep-access page only with a fake `chrome.offscreen`; none of it was run in a real browser, and the popup and manager layout with the extra icons has not been re-measured:

| Check | Result |
|---|---|
| Unit tests (`node --test tests/*.test.js`): model, file store with a simulated disk (including tests for Save, Refresh, the file fingerprint and the keep-alive logic), both languages have identical keys | 64 passed (2.2.0) |
| Real Chromium with the extension loaded (26 scenarios): create/edit/pin/delete/undo from the UI, popup save, service-worker save, live update from an outside write, lost permission → grant → queued save written, broken file left untouched | 26 passed, no console errors |
| Layout check in Chromium: popup (384 px) and manager (1280 and 420 px), English and Arabic, light and dark, with very long names | 16 of 16 without horizontal overflow (the same check fails when the fix is removed) |
| The real toolbar popup (opened with `chrome.action.openPopup()` in headed Chromium, inspected over the DevTools protocol), first load, English and Arabic, with a 27-collection file | 384 × 560 px, 27 rows, no exceptions. Before the 2.0.1 fix the same popup opened 205 px wide |
| Stress: 2 to 4 simulated browsers saving at random in the same milliseconds, about 3000 acknowledged saves | 0 lost, 0 duplicated. Before the history mechanism the same test lost 105 of 283 |

**Limits of these tests, stated plainly.** The browser scenarios used the browser's private file system (the same `FileSystemFileHandle` API, but not a file picked in the native dialog), because the native picker and permission prompt cannot be automated. Not verified: the native file picker, the real permission prompt after a browser restart (and whether it can be answered from the popup, which is why a full-page fallback link is shown), and two different real browsers (such as Chrome and Edge) writing the same disk file together. Also not verified: the current-tab Save button in the real toolbar popup, because opening the popup through the API does not grant `activeTab` the way a real click on the icon does (the save path itself is covered by the scenarios above). Please try those once on your machine.

## Security and privacy

- No network access of any kind, no analytics, no accounts. `host_permissions` is empty, so Keepit cannot read the pages you visit.
- Titles, links and notes are rendered with `textContent` only; there is no `innerHTML`, `eval` or inline script anywhere. Only `http` and `https` links are saved or opened (`javascript:`, `file:`, `chrome:` and `data:` are rejected, also when they arrive inside a hand-edited file).
- The file is treated as untrusted input: every field is validated and size-limited on load, and a `__proto__` key in the JSON cannot pollute objects.
- Site icons come from Chrome's local favicon cache (`favicon` permission), so no request is sent to any saved site.
- CSP: `script-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'`.

| Permission | Why |
|---|---|
| `storage` | per-browser preferences, the right-click menu names and the queue of saves waiting for access |
| `contextMenus` | the *Add to Keepit* menu |
| `activeTab` | read the title and link of the current tab only when you click, press the shortcut or use the menu |
| `favicon` | show site icons from Chrome's cache |

## Known limitations

- Browsers have no file-change event, so "live" means checking the file twice a second. A change appears within about 0.5 to 1 s, and only in a window that is visible; a hidden window catches up when you return to it.
- There is no lock between different browsers. Simultaneous saves are repaired as described above, but under extreme contention a save can be refused with a visible "try again" message (about 3% in the artificial stress test, which hammers the file within milliseconds). It is never silent.
- The repair window is 20 seconds, and the file remembers the last 32 changes.
- Not carried over from 1.17.1: Chrome bookmarks and Netscape HTML import/export, automatic snapshots (keep the data file in a backed-up or versioned folder instead; the 30-day trash remains), and merge/replace pull modes (not needed, since the file is the data).
- Firefox, Safari and browsers without the File System Access API are not supported.

## Roadmap

1. Verify and tune the permission flow in real browsers (native picker, restart, Edge and Brave).
2. Re-run the real-browser and layout checks with the Save button, and replace the screenshots in `docs/images/` (they predate it).
3. Optional bookmarks import/export if you miss it.
4. Optional daily copy of the data file next to it for extra safety.

## License

MIT.
