# Pata

A light Markdown reader for the Mac that shows you what changed.

Pata opens `.md` files and folders, sets them like a printed page, and marks every edit since you last read them, made by you, a colleague or an agent. It is one native window around the web view macOS already has: about 11 MB, no account, no tracking, nothing running once you close it. *Pata* (পাতা) is Bengali for a page, and for a leaf.

![A plan with three edits marked beside the text, the files on the left, the contents on the right](docs/pictures/1-changes.png)

![By night: a page with numbered steps, server settings in colour and a warning](docs/pictures/2-by-night.png)

![A table, a diagram and a formula](docs/pictures/3-diagrams-and-maths.png)

![A menu in English and Bengali](docs/pictures/4-bengali.png)

The pictures show made-up documents, the ones in [docs/sample](docs/sample). They are Pata's own page drawn in WebKit outside a Mac, so the typeface and the edge of the window differ from what you will see.

## Install

1. Download `install-pata.sh` from [Releases](../../releases).
2. Run one line in Terminal:

```sh
sh ~/Downloads/install-pata.sh
```

It builds the app on your Mac from the source it carries, puts it in Applications and opens it. It downloads nothing and asks for no password. It needs macOS 14 or later and Apple's Command Line Tools (`xcode-select --install`).

- `sh install-pata.sh source ~/pata-reader` only unpacks the source.
- `sh install-pata.sh remove` moves the app and its records to the Trash.

There is no ready-made app to download: that would need a paid Apple certificate, or macOS would warn you off. A script is easy to read before you run it, and you should.

Opening `.md` files from Finder is a setting you turn on in the app: **Pata > Open .md Files with Pata…** asks first and says how to change it back.

## What it does

- **What changed:** each edit since you last read a file is marked beside its block, with the new words tinted and the old version one press away. It can also compare with an earlier Git version or another file.
- **Following along:** with ⇧⌘J the page moves to each edit as it is saved.
- **In Finder:** the space bar shows a set page for a `.md` file, from a small sandboxed extension that can read only that file.
- **Your files:** folders with search in every file, quick open (⌘P), tabs, wiki links, `@imports`, and which files link here.
- **The page:** a see-through Mac sidebar or one of four colour frames, by day and night, four typefaces, callouts, footnotes, maths, Mermaid diagrams, code colours for 97 languages, sortable tables, folding, and proper settings for Bengali and Arabic.
- **Reading:** highlights and notes kept beside the file, find with patterns, reading aloud, your place kept in every file, print to PDF, one-file HTML.
- **One kind of edit:** ticking a task box changes that one character in the file, after you allow it once.

## Light

- About 300 KB is read at start. Diagrams, maths, code colours, emoji names, front matter and the Bengali and Arabic fonts load only when a page has them.
- Nothing polls. macOS tells the app when a file changes. The app quits when its window closes.
- Only two files are held drawn, however many tabs are open. A minute after you turn to another app, only the one on screen is kept.
- Measured on a Mac mini, over all of Pata's processes: 127 MB just after starting with three files open (version 2.2), about 175 MB after a long look through big files, and 0% processor at rest. Printing a 12-page file took it to about 260 MB, and that stays until Pata quits.

## Private

- A document cannot run anything. Its HTML goes through a list of allowed tags, the window runs only scripts from inside the app, and Mermaid draws in a sandboxed frame whose result is shown as a picture.
- The page can ask the Mac side only for the fixed list in `-handle:reply:` in `mac/main.m`. None of it runs a program of the page's choosing, writes a file of its choosing or fetches anything but a picture.
- Pictures on the web wait until you say yes. Nothing else goes on the network.
- What Pata remembers is in `~/Library/Application Support/Pata`: settings, open tabs, and for each file the text you last read, your place and your highlights.

## Limits

- It is young, and has been used on one Mac so far.
- It is signed only for the Mac that builds it, so copy the installer to another Mac, not the app.
- macOS asks once before Pata may read Desktop, Documents or Downloads, and again after you install a new version.
- The preview in Finder leaves out pictures beside the file and diagrams, because it may read only the file itself. If another app also previews Markdown, macOS picks one: see System Settings > General > Login Items & Extensions > Quick Look.
- Files over 25 MB are not opened.

## Where things are

| Folder | What is in it |
|---|---|
| `mac/` | `main.m` is the window, menus, dialogs and the list of things the page may ask for. `Files.m` is everything that touches files, with tests. `preview/` is the extension for Finder. `install.sh` is the front of the installer. |
| `web/src/` | The reader. `main.js` starts it and holds the commands. `app.js` has tabs, places and disk changes. `doc.js` draws one file. `markdown.js` parses, `safe.js` cleans, `enhance.js` adds the tools, `changes.js` finds edits. `preview.js` makes the page Finder shows. |
| `web/css/` | `theme.css` has every colour, `app.css` the window, `doc.css` the page. |
| `web/grammars/` | Code colours written for Pata. The others come from Shiki. |
| `web/vendor/` | Libraries, made by `npm run vendor`. Not in the repository. |
| `tools/` | Build, pack, icons, pictures, and a check of the Mac code on Linux. |
| `test/` | The app run in Node with a stand-in for the Mac side, hostile files, and a check of colours and class names. |

## Work on it

With Node 22 or later:

```sh
npm install
npm run vendor   # makes web/vendor
npm test
npm run pack     # makes dist/install-pata.sh (on a Mac it needs GNU tar as tar)
sh tools/try-installer.sh   # walks through the installer with stand-ins for the Mac's commands
```

Set `PATA_INSPECT=1` when starting the app from Terminal to use Safari's Web Inspector on it, and `PATA_RECORDS=/some/folder` to start it with none of your own files and settings.

[CONTRIBUTING.md](CONTRIBUTING.md) says how to help, and [SECURITY.md](SECURITY.md) how to report a security hole privately.

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) names what Pata stands on, above all [markdown-it](https://github.com/markdown-it/markdown-it), [Shiki](https://github.com/shikijs/shiki), [KaTeX](https://github.com/KaTeX/KaTeX), [Mermaid](https://github.com/mermaid-js/mermaid) and [DOMPurify](https://github.com/cure53/DOMPurify).
