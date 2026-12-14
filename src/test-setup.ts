function installObserver(): void {
  if (typeof globalThis.IntersectionObserver === 'function') return;

  class IntersectionObserver {
    observe(): void {
      // no-op for tests
    }

    unobserve(): void {
      // no-op for tests
    }

    disconnect(): void {
      // no-op for tests
    }
  }

  globalThis.IntersectionObserver =
    IntersectionObserver as unknown as typeof globalThis.IntersectionObserver;
}

function installStorage(key: 'localStorage' | 'sessionStorage'): void {
  const current = globalThis[key];
  if (
    current &&
    typeof current.getItem === 'function' &&
    typeof current.setItem === 'function' &&
    typeof current.clear === 'function'
  ) {
    return;
  }

  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(name) {
      return store.get(name) ?? null;
    },
    key(index) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(name) {
      store.delete(name);
    },
    setItem(name, value) {
      store.set(name, String(value));
    },
  };
  Object.defineProperty(globalThis, key, { configurable: true, value: storage });
}

installObserver();
installStorage('localStorage');
installStorage('sessionStorage');
