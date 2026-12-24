const store = new Map();
export default {
  getItem: async (key) => store.get(key) ?? null,
  setItem: async (key, value) => void store.set(key, value),
  removeItem: async (key) => void store.delete(key),
  clear: async () => store.clear(),
};
