// Tokens live ONLY in expo-secure-store (.claude/rules/security.md §1): never in AsyncStorage, the
// query cache or logs. Both tokens are one entry, so a write can never leave half of a pair. The access
// token is also held in memory so a request doesn't hit the keystore; the refresh token is read from
// SecureStore when needed. A rotated pair the keystore refused is held in memory until a retry saves it:
// the server has already rotated the old one away, so dropping it would sign the person out.
import * as SecureStore from 'expo-secure-store';

import type { TokenPair } from '../api/identity';

const KEY = 'zn.tokens';
/** The two entries used before 2026-11-25; still read, gone at the next save. */
const OLD_ACCESS_KEY = 'zn.accessToken';
const OLD_REFRESH_KEY = 'zn.refreshToken';

/**
 * iOS: readable while the phone is locked (after its first unlock), so a refresh during a tracked trip does not fail. Android
 * ignores it.
 */
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

let accessInMemory: string | null = null;
/** A rotated pair that is not on the device yet. */
let unsaved: TokenPair | null = null;

/** One keystore write at a time, so a retry can never land after a sign-out has wiped the entry. */
let lastWrite: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const write = lastWrite.then(job);
  lastWrite = write.catch(() => undefined);
  return write;
}

async function store(tokens: TokenPair): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(tokens), OPTIONS);
  await Promise.allSettled([SecureStore.deleteItemAsync(OLD_ACCESS_KEY), SecureStore.deleteItemAsync(OLD_REFRESH_KEY)]);
}

async function readStored(): Promise<TokenPair | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (raw) return JSON.parse(raw) as TokenPair;
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(OLD_ACCESS_KEY),
    SecureStore.getItemAsync(OLD_REFRESH_KEY),
  ]);
  return accessToken && refreshToken ? { accessToken, refreshToken } : null;
}

/** Login: persists the pair. Rejects if the device cannot store it, so a session never starts unsaved. */
export const saveTokens = (tokens: TokenPair): Promise<void> =>
  inOrder(async () => {
    await store(tokens);
    accessInMemory = tokens.accessToken;
    unsaved = null;
  });

/** A rotated pair: stored before this resolves. If the keystore refuses, the session goes on from memory and the save is retried. */
export async function adoptTokens(tokens: TokenPair): Promise<void> {
  accessInMemory = tokens.accessToken;
  unsaved = tokens;
  await saveUnsaved();
  await saveUnsaved(); // once more at once; after that before each request
}

/** Tries again to store a pair the keystore refused. Never rejects; nothing to do when all is saved. */
export async function saveUnsaved(): Promise<void> {
  if (!unsaved) return;
  await inOrder(async () => {
    const tokens = unsaved;
    if (!tokens) return; // saved meanwhile, or signed out
    await store(tokens);
    if (unsaved === tokens) unsaved = null;
  }).catch(() => undefined);
}

export async function loadTokens(): Promise<TokenPair | null> {
  const tokens = unsaved ?? (await readStored());
  accessInMemory = tokens?.accessToken ?? null;
  return tokens;
}

export async function loadAccessToken(): Promise<string | null> {
  return accessInMemory ?? (await readStored())?.accessToken ?? null;
}

export async function loadRefreshToken(): Promise<string | null> {
  return (unsaved ?? (await readStored()))?.refreshToken ?? null;
}

export async function clearTokens(): Promise<void> {
  accessInMemory = null;
  unsaved = null;
  await inOrder(async () => {
    accessInMemory = null; // a save that was still running has set it again
    await Promise.all([KEY, OLD_ACCESS_KEY, OLD_REFRESH_KEY].map((key) => SecureStore.deleteItemAsync(key)));
  });
}
