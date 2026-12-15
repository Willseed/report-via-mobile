function installObserver(): void {
  if (typeof globalThis.IntersectionObserver === 'function') return;

  class IntersectionObserver {
    observe(): void {
      return;
    }
    unobserve(): void {
      return;
    }
    disconnect(): void {
      return;
    }
  }

  globalThis.IntersectionObserver =
    IntersectionObserver as unknown as typeof globalThis.IntersectionObserver;
}

function installStorage(name: 'localStorage' | 'sessionStorage'): void {
  const current: Partial<Storage> =
    name === 'localStorage' ? globalThis.localStorage : globalThis.sessionStorage;
  if (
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
    getItem(itemName) {
      return store.get(itemName) ?? null;
    },
    key(index) {
      return index < 0 ? null : (Array.from(store.keys()).at(index) ?? null);
    },
    removeItem(itemName) {
      store.delete(itemName);
    },
    setItem(itemName, value) {
      store.set(itemName, String(value));
    },
  };
  if (name === 'localStorage') {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    return;
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
}

installObserver();
installStorage('localStorage');
installStorage('sessionStorage');
