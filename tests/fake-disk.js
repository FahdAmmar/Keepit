// A fake "disk" that behaves like the File System Access API closely enough to test the store.
// Several stores (= several browsers) can share one disk.

const notAllowed = () => Object.assign(new Error('permission lost'), { name: 'NotAllowedError' });

export class FakeDisk {
  constructor(text = '') {
    this.text = text;
    this.mtime = 1;
    this.permission = 'granted';
    this.writes = 0;
    this.onRead = null;  // (disk) => void, runs right after a getFile() snapshot is taken
    this.onClose = null; // (disk) => void, runs right after a write was swapped in
  }

  handle(name = 'keepit-data.json') {
    const disk = this;
    return {
      name,
      async queryPermission() { return disk.permission; },
      async requestPermission() { return disk.permission; },
      async getFile() {
        if (disk.permission !== 'granted') throw notAllowed(); // like the browser once access was revoked
        const { text, mtime } = disk;
        const file = { lastModified: mtime, size: Buffer.byteLength(text), text: async () => text };
        disk.onRead?.(disk);
        return file;
      },
      async createWritable() {
        if (disk.permission !== 'granted') throw notAllowed();
        let buffer = '';
        return {
          async write(chunk) { buffer += chunk; },
          async close() {
            disk.text = buffer;
            disk.mtime += 1;
            disk.writes += 1;
            disk.onClose?.(disk);
          },
          async abort() {},
        };
      },
    };
  }

  /** Simulates another program editing the file by hand. */
  edit(text) {
    this.text = text;
    this.mtime += 1;
  }
}

export function memoryHandles(handle = null) {
  return {
    get: async () => handle,
    set: async (h) => { handle = h; },
    clear: async () => { handle = null; },
  };
}

export function memoryStorage() {
  const map = new Map();
  return {
    get: async (key) => map.get(key),
    set: async (key, value) => { map.set(key, structuredClone(value)); },
    dump: () => Object.fromEntries(map),
  };
}
