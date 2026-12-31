# Welcome to Pata

*Pata* (পাতা) is Bengali for a page, and for a leaf. This is a page about reading Markdown on your Mac, and it is itself a Markdown file, so everything below is the real thing.

> [!TIP]
> Press <kbd>⌘P</kbd> and type a few letters of any file. Press <kbd>⇧⌘P</kbd> for everything Pata can do.

## Changes show up as they happen

Pata keeps the text you last read. When a file changes, by your hand or by an agent's, each edit is marked beside the block it is in, with the new words tinted. Press <kbd>n</kbd> and <kbd>p</kbd> to step through them, or point at a marked block and press **Before** to see how it read. Two edits on this page are marked as an example.

- **Folders** you add on the left are searched by name and by every word in them.
- **Follow along** with <kbd>⇧⌘J</kbd>, and the page moves to each edit as it is saved.
- **Finder** shows a set page when you press the space bar on a `.md` file.
- **Copy** a command or a title between `backticks` with one click.
- **Highlights** and notes are kept beside the file and never change it.
- **Earlier versions** come from Git, if the file is in a repository.

## Made for working files

| Kind | What you get | Press |
|---|---|---|
| Plans and task lists | Ticks that save to the file, and a count of what is left | click a box |
| READMEs | Callouts, badges, folded sections, relative links | click a link |
| `CLAUDE.md` and `AGENTS.md` | `@imports` become links | click a link |
| Long references | Fold every section, then open the one you need | <kbd>⇧⌘P</kbd> |
| Tables | Sort by a column, or copy into a spreadsheet | click a heading |

- [x] Read this far
- [ ] Add a folder of your own
- [ ] Select a sentence and highlight it

### Code

```yaml title="deploy.yml" {6-7}
deploy:
  stage: release
  image: alpine:3.21
  rules:
    - if: $CI_COMMIT_TAG
  script:
    - ./release.sh "$CI_COMMIT_TAG"
```

```diff
- replicas: 1
+ replicas: 3
```

### Diagrams

```mermaid
flowchart LR
  E[Your editor] -->|saves| F[(plan.md)]
  F --> P{Changed?}
  P -->|yes| M[Marked on the page]
  P -->|no| R[Keep reading]
```

### Maths

The chance that a deploy of $n$ steps goes through, when each step works with probability $p$:

$$
P(\text{all } n) = p^{\,n}, \qquad p = 0.99,\; n = 50 \;\Rightarrow\; P \approx 0.605
$$

## বাংলা আর العربية

বাংলা লেখা এখানে নিজের হরফে, একটু বেশি জায়গা নিয়ে বসে, যাতে যুক্তাক্ষর আর কার চিহ্ন গায়ে গায়ে না লাগে।

النص العربي يُكتب من اليمين إلى اليسار، وتبقى أسماء الملفات مثل `README.md` في مكانها الصحيح.

## Light, and private

Pata uses the Mac's own web view. It does nothing while you read, starts the parts for diagrams, maths and code colours only when a page has them, and quits when you close the window. A file cannot run anything here: scripts, forms and hidden frames are dropped, and pictures on the web wait until you say so.[^1]

[^1]: Loading a picture tells its site that you opened the file. You can allow all of them under **Text and colours**.
