/**
 * Where the login session lives between app starts (like Facebook or Instagram).
 *
 *   Web     -> window.localStorage          (persistSession + autoRefreshToken)
 *   Native  -> expo-secure-store            (Keychain / Android Keystore)
 *
 * The password is never stored, only the Supabase session (access token and
 * refresh token). SecureStore refuses values over 2048 bytes, and a session can
 * be longer than that, so the value is split into numbered chunks.
 */
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const CHUNK_SIZE = 1800;
const COUNT_SUFFIX = ".chunks";

type SecureStore = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

let secureStore: SecureStore | null | undefined;

/** Loads SecureStore once. Web has no SecureStore, so it stays null there. */
async function loadSecureStore(): Promise<SecureStore | null> {
  if (secureStore !== undefined) return secureStore;
  if (Platform.OS === "web") {
    secureStore = null;
    return null;
  }
  try {
    const mod = await import("expo-secure-store");
    secureStore = {
      getItemAsync: mod.getItemAsync,
      setItemAsync: mod.setItemAsync,
      deleteItemAsync: mod.deleteItemAsync,
    };
  } catch {
    // Expo Go or an older build without the module: fall back to AsyncStorage.
    secureStore = null;
  }
  return secureStore;
}

function webStorage(): Storage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

async function nativeGet(store: SecureStore, key: string): Promise<string | null> {
  const count = Number((await store.getItemAsync(key + COUNT_SUFFIX)) ?? "0");
  if (!count) return await store.getItemAsync(key);
  let value = "";
  for (let i = 0; i < count; i += 1) {
    value += (await store.getItemAsync(`${key}.${i}`)) ?? "";
  }
  return value || null;
}

async function nativeSet(store: SecureStore, key: string, value: string): Promise<void> {
  const previous = Number((await store.getItemAsync(key + COUNT_SUFFIX)) ?? "0");
  await store.deleteItemAsync(key);
  const count = Math.ceil(value.length / CHUNK_SIZE);
  for (let i = 0; i < count; i += 1) {
    await store.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
  }
  // Clear chunks from a longer previous value.
  for (let i = count; i < previous; i += 1) {
    await store.deleteItemAsync(`${key}.${i}`);
  }
  await store.setItemAsync(key + COUNT_SUFFIX, String(count));
}

async function nativeRemove(store: SecureStore, key: string): Promise<void> {
  const previous = Number((await store.getItemAsync(key + COUNT_SUFFIX)) ?? "0");
  await store.deleteItemAsync(key);
  for (let i = 0; i < previous; i += 1) {
    await store.deleteItemAsync(`${key}.${i}`);
  }
  await store.deleteItemAsync(key + COUNT_SUFFIX);
}

export const authStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      const local = webStorage();
      if (local) return local.getItem(key);
      return await AsyncStorage.getItem(key);
    }
    const store = await loadSecureStore();
    if (!store) return await AsyncStorage.getItem(key);
    try {
      return await nativeGet(store, key);
    } catch {
      return await AsyncStorage.getItem(key);
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      const local = webStorage();
      if (local) {
        local.setItem(key, value);
        return;
      }
      await AsyncStorage.setItem(key, value);
      return;
    }
    const store = await loadSecureStore();
    if (!store) {
      await AsyncStorage.setItem(key, value);
      return;
    }
    try {
      await nativeSet(store, key, value);
    } catch {
      await AsyncStorage.setItem(key, value);
    }
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      const local = webStorage();
      if (local) {
        local.removeItem(key);
        return;
      }
      await AsyncStorage.removeItem(key);
      return;
    }
    const store = await loadSecureStore();
    if (!store) {
      await AsyncStorage.removeItem(key);
      return;
    }
    try {
      await nativeRemove(store, key);
    } catch {
      await AsyncStorage.removeItem(key);
    }
  },
};
