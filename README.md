<div align="center">

<img src="icons/icon128.png" width="84" alt="Keepit icon" />

# Keepit

**Save sites into color-coded collections kept in one JSON file on your computer.**
No account, no server, no website access.

![Version](https://img.shields.io/badge/version-2.8.0-ffd84d?style=flat-square)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![HTML](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-663399?style=flat-square&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Node test runner](https://img.shields.io/badge/tests-node%3Atest-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-22a06b?style=flat-square)

<img src="docs/images/manager-light.webp" width="880" alt="Manager page, light theme" />

| Popup | Dark | Arabic (RTL) | Menu |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/popup-light.webp" width="200" alt="Popup, light" /> | <img src="docs/images/popup-dark.webp" width="200" alt="Popup, dark" /> | <img src="docs/images/popup-rtl.webp" width="200" alt="Popup, Arabic" /> | <img src="docs/images/popup-menu.webp" width="200" alt="Popup menu with themes, palettes and languages" /> |

**Side panel**

<img src="docs/images/panel-light.webp" width="260" alt="Side panel, English light" /> <img src="docs/images/panel-rtl.webp" width="260" alt="Side panel, Arabic dark" />

**Six color palettes, each in light and dark**

<img src="docs/images/palettes.webp" width="780" alt="Graphite, Ink, Pine, Ocean, Iris and Sand palettes" />

<img src="docs/images/manager-dark.webp" width="430" alt="Manager, dark" /> <img src="docs/images/manager-rtl.webp" width="430" alt="Manager, Arabic" />

<img src="docs/images/manager-export.webp" width="430" alt="Export as JSON, HTML or Markdown" /> <img src="docs/images/manager-duplicates.webp" width="430" alt="Duplicate sites finder" />

<img src="docs/images/settings-permissions.webp" width="520" alt="Permissions in Settings" />

<sub>Screenshots render the extension's own pages in Chromium with sample data; the browser's <code>chrome.*</code> APIs are stubbed.</sub>

</div>

<div dir="rtl">

## نبذة بالعربية

**Keepit** تحفظ مواقعك في مجموعات ملوّنة، وبياناتك كلها في **ملف JSON واحد على جهازك** تختاره أنت. لا حساب ولا خادم ولا اتصال شبكي.

- **الجديد:** لوحة جانبية، وست لوحات ألوان، وترتيب بالسحب والإفلات، واستيراد إشارات المتصفح، والتصدير بصيغ JSON وHTML وMarkdown، وكشف المواقع المكررة.
- **أذونات قليلة** لا يعرض المتصفح أي تحذير لها عند التثبيت، وأيقونات المواقع و«إبقاء الوصول» اختيارية.
- **خفيفة**: بلا مكتبات خارجية ولا خطوة بناء، ولا تعمل في الخلفية بلا سبب.

</div>

## About

Keepit is a Manifest V3 extension for Chromium browsers. You choose a JSON file once; every change is written to it straight away, so your data stays readable, portable and yours.

### What's new since 2.3.0

- **Side panel:** every collection beside the page, with search, drag and drop, and saving a link by dragging it onto a collection.
- **Palettes:** Graphite (default), Ink, Pine, Ocean, Iris and Sand, with system, light or dark theme.
- **Ordering:** drag and drop, or `Alt` + `↑` `↓` `Home` `End`.
- **Import / export:** browser bookmarks (HTML) import; export as Keepit JSON, bookmarks HTML or Markdown.
- **Duplicate finder** across collections: keep one copy, the others go to the trash.
- **Keyboard search:** arrows highlight a result, `Enter` opens it.
- **No blank popup:** a startup failure now shows a message.
- **Fixes:** overlapping palette labels, shrunken collection color picker, wrong permission count in Settings.

### Features

- **Collections** with 7 colors (each has its own shape), pinning, rename and five sort modes.
- **Sites:** add, edit, move, delete, bulk select, open all, copy all links of a collection.
- **Save from anywhere:** popup, right-click menu, or `Ctrl+Shift+S` / `⌘+Shift+S` (last used collection).
- **Safety:** the same page is not saved twice in one collection; trash for 30 days with Undo.
- **Search** across titles, links, notes and collection names (`Ctrl+K` or `/`).
- **Arabic and English** with full RTL.

### Install

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. **Load unpacked** and choose the folder that directly contains `manifest.json`.
3. In the manager, choose **Create new file…** or **Open existing file…**.
4. Pin the Keepit icon.

Needs Chromium 123 or newer with the File System Access API. Firefox and Safari are not supported.
**Updating:** replace the folder's contents, then press **Reload**. Your data file is not inside the extension.

### Permissions

| Permission | When | Why |
|---|---|---|
| `storage` | required | theme, palette, language, menu names, saves waiting for file access |
| `contextMenus` | required | the *Add to Keepit* menu |
| `activeTab` | required | title and link of the current tab, only when you ask |
| `sidePanel` | required | show collections beside the page |
| `favicon` | optional | site icons from the browser's cache (Chrome shows a prompt) |
| `offscreen` | optional | hidden page that keeps file access while the browser is open |

No host permissions, no content scripts, no remote code. Chrome's [permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list) shows no install warning for the four required ones.

### How it works

```
change ─► read file ─► apply ONE operation ─► write ─► read back and check
                                                        └─ replaced by another browser? redo on top
```

- **The file is the database.** `chrome.storage` holds only preferences and a small queue.
- **Two browsers can share one file:** each change applies to the latest version. There is no lock, so an extreme collision can ask you to try again.
- **Live refresh:** a visible Keepit page checks the file every 10 s and on focus.
- **File access:** Chromium may drop it when the last Keepit page closes. Press **Grant access**; queued saves are then written.

### Project structure

```
manifest.json     MV3, 4 required + 2 optional permissions, strict CSP
background.js     service worker: shortcut, right-click menu, badge
core/             data model, file store, permissions, UI kit, i18n, palettes
popup/ manager/ panel/ settings/ offscreen/     the pages
icons/ docs/images/                             assets
tests/            Node's built-in test runner, no packages
```

### Testing

```bash
node --test       # or: npm test
```

| Check (2.8.0) | Result |
|---|---|
| Unit tests: data model, two-browser races, permissions, WCAG contrast, translations, layout guards, stress | 142 passed (Node 22) |
| Popup, manager, side panel and settings in Chromium with stubbed `chrome.*` APIs | no page errors |
| Saving from the popup writes to the file (same setup) | passed |

**Not verified:** loading this build as an installed extension, the real permission prompts and file picker, dragging from the address bar, a browser restart, Edge and Brave.

### Security and privacy

- No network access, no analytics, no accounts.
- Text is rendered without `innerHTML`, `eval` or inline script. Only `http` and `https` links are saved or opened.
- The data file is treated as untrusted input: validated and size-limited.
- CSP: `script-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'`.

## Possible future additions

1. Save all open tabs, and open a collection as a tab group.
2. Scheduled backup copies of the data file.
3. Tags across collections.
4. Verify the permission flow in real Edge and Brave, including a restart.
5. A virtual list for very large collections.

## License

[MIT](LICENSE)
