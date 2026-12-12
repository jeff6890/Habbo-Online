const memoryStore = new Map<string, string>();

export async function loadSetting(key: string, fallback: string): Promise<string> {
  try {
    const pf = window.pillowfort?.storage;
    if (pf?.get) {
      const result = await Promise.race([
        Promise.resolve(pf.get<string>(key, undefined)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
      if (typeof result === 'string') return result;
    } else if (pf?.getItem) {
      const result = await Promise.race([
        Promise.resolve(pf.getItem(key)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
      if (typeof result === 'string') return result;
    }
  } catch {
    // Fall through to local/memory fallback
  }

  try {
    const val = window.localStorage.getItem(`qcl_${key}`);
    if (val !== null) return val;
  } catch {
    // Sandboxed iframe without localStorage
  }

  return memoryStore.get(key) ?? fallback;
}

export function saveSetting(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    const pf = window.pillowfort?.storage;
    if (pf?.set) {
      void pf.set(key, value);
    } else if (pf?.setItem) {
      void pf.setItem(key, value);
    }
  } catch {
    // Fall through
  }

  try {
    window.localStorage.setItem(`qcl_${key}`, value);
  } catch {
    // Sandboxed iframe without localStorage
  }
}
