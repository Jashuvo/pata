// The Mac app. Every call goes to a short, fixed list of things in mac/main.m. There is no call that runs a program
// of the page's choosing, writes a file of its choosing, or fetches anything but a picture.
const call = async (op, args = {}) => {
  try { return await webkit.messageHandlers.pata.postMessage({ op, ...args }); } catch (e) { throw new Error(String(e?.message ?? e)); }
};
const address = (kind, rest) => `pata://${kind}/${rest}`;

export function macHost() {
  return {
    kind: 'mac', home: '', canWrite: true, canWatch: true, canReveal: true, canGit: true, canPrint: true, canSave: true, canDefault: true,
    boot: () => call('boot'),
    openFiles: () => call('pickFiles'),
    openFolder: () => call('pickFolder'),
    /** { text, size, mtime } */
    read: path => call('read', { path }),
    stat: path => call('stat', { path }),
    exists: path => call('stat', { path }).then(() => true, () => false),
    scan: root => call('scan', { root }),
    /** Changes one character: the space or x between the brackets of a task, if the line still reads as expected. */
    tick: (path, line, on, expected) => call('tick', { path, line, on, expected }),
    watch: (files, roots) => call('watch', { files, roots }),
    imageURL: path => address('image', path.split('/').map(encodeURIComponent).join('/').replace(/^\//, '')),
    webImageURL: url => address('web', encodeURIComponent(url)),
    copy: text => call('copy', { text }),
    save: (name, text) => call('save', { name, text }),
    print: () => call('print'),
    reveal: path => call('reveal', { path }),
    editors: () => call('editors'),
    edit: (editor, path, line) => call('edit', { editor, path, line: line + 1 }),
    commits: path => call('commits', { path }),
    versionAt: (path, commit) => call('version', { path, commit }),
    recentMarkdown: () => call('recent'),
    findByName: words => call('findByName', { words }),
    isDefault: () => call('isDefault'),
    makeDefault: () => call('makeDefault'),
    frame: (colour, rail, glass, look) => call('frame', { colour, rail, glass, look }),
    ready: () => call('ready'),
    close: () => call('close'),
    drag: () => call('drag'),
    zoom: () => call('zoom'),
    store: {
      get: path => call('storeGet', { path }),
      put: (path, json) => call('storePut', { path, json }),
      drop: path => call('storeDrop', { path }),
    },
  };
}
