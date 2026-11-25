import * as SecureStore from 'expo-secure-store';

import {
  adoptTokens,
  clearTokens,
  loadAccessToken,
  loadRefreshToken,
  loadTokens,
  saveTokens,
  saveUnsaved,
} from '../tokenStore';

const OPTIONS = { keychainAccessible: 'after-first-unlock' };
const OLD = { accessToken: 'a1', refreshToken: 'r1' };
const NEW = { accessToken: 'a2', refreshToken: 'r2' };

const mockStore = new Map<string, string>();
async function mockWriteEntry(key: string, value: string): Promise<void> {
  mockStore.set(key, value);
}
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  setItemAsync: jest.fn((key: string, value: string) => mockWriteEntry(key, value)),
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  deleteItemAsync: jest.fn(async (key: string) => void mockStore.delete(key)),
}));

const setItem = jest.mocked(SecureStore.setItemAsync);

describe('tokenStore', () => {
  beforeEach(async () => {
    await clearTokens();
    mockStore.clear();
    jest.clearAllMocks();
    setItem.mockReset().mockImplementation(mockWriteEntry);
  });

  it('serves the access token from memory but reads the refresh token from SecureStore', async () => {
    await saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    (SecureStore.getItemAsync as jest.Mock).mockClear();
    expect(await loadAccessToken()).toBe('a1');
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    expect(await loadRefreshToken()).toBe('r1');
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith('zn.tokens');
  });

  it('forgets the in-memory access token when cleared', async () => {
    await saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    await clearTokens();
    expect(await loadAccessToken()).toBeNull();
  });

  it('round-trips a token pair through SecureStore', async () => {
    await saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    expect(await loadTokens()).toEqual({ accessToken: 'a1', refreshToken: 'r1' });
  });

  it('returns null when nothing (or only half a pair) is stored', async () => {
    expect(await loadTokens()).toBeNull();
    mockStore.set('zn.accessToken', 'a1');
    expect(await loadTokens()).toBeNull();
  });

  it('clears both tokens', async () => {
    await saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    await clearTokens();
    expect(await loadTokens()).toBeNull();
    expect(mockStore.size).toBe(0);
  });

  it('writes the pair as ONE entry, readable after the first unlock (iOS, a refresh on a locked phone)', async () => {
    await saveTokens(OLD);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledWith('zn.tokens', JSON.stringify(OLD), OPTIONS);
  });

  it('propagates a storage failure so the caller never proceeds unsaved', async () => {
    setItem.mockRejectedValueOnce(new Error('keystore'));
    await expect(saveTokens({ accessToken: 'a', refreshToken: 'r' })).rejects.toThrow('keystore');
  });

  it('reads the two entries of the old layout and deletes them at the next save', async () => {
    mockStore.set('zn.accessToken', 'oa');
    mockStore.set('zn.refreshToken', 'or');
    expect(await loadTokens()).toEqual({ accessToken: 'oa', refreshToken: 'or' });
    expect(await loadRefreshToken()).toBe('or');

    await saveTokens(NEW);

    expect(mockStore.has('zn.accessToken')).toBe(false);
    expect(mockStore.has('zn.refreshToken')).toBe(false);
    expect(await loadTokens()).toEqual(NEW);
  });

  it('a half old pair is no pair, in either direction', async () => {
    mockStore.set('zn.refreshToken', 'or');
    expect(await loadTokens()).toBeNull();
    mockStore.clear();
    mockStore.set('zn.accessToken', 'oa');
    expect(await loadTokens()).toBeNull();
  });

  it('the new entry wins over old entries that are still there', async () => {
    mockStore.set('zn.accessToken', 'oa');
    mockStore.set('zn.refreshToken', 'or');
    mockStore.set('zn.tokens', JSON.stringify(NEW));
    expect(await loadTokens()).toEqual(NEW);
  });

  it('a refused save keeps the old in-memory token', async () => {
    await saveTokens(OLD);
    setItem.mockRejectedValueOnce(new Error('keystore'));
    await expect(saveTokens(NEW)).rejects.toThrow('keystore');
    expect(await loadAccessToken()).toBe('a1');
    expect(await loadTokens()).toEqual(OLD);
  });

  it('adoptTokens with a keystore that refuses every try: resolves and serves the new pair from memory', async () => {
    setItem.mockRejectedValue(new Error('keystore'));
    await adoptTokens(NEW);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(await loadAccessToken()).toBe('a2');
    expect(await loadRefreshToken()).toBe('r2');
    expect(await loadTokens()).toEqual(NEW);
  });

  it('an unsaved pair is stored by the next saveUnsaved once the keystore works, then never again', async () => {
    setItem.mockRejectedValue(new Error('keystore'));
    await adoptTokens(NEW);
    setItem.mockImplementation(mockWriteEntry);
    await saveUnsaved();
    expect(JSON.parse(mockStore.get('zn.tokens') ?? 'null')).toEqual(NEW);
    setItem.mockClear();
    await saveUnsaved();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('adoptTokens with one failed try: stored by the immediate second try', async () => {
    setItem.mockRejectedValueOnce(new Error('blip'));
    await adoptTokens(NEW);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(JSON.parse(mockStore.get('zn.tokens') ?? 'null')).toEqual(NEW);
  });

  it('clearTokens after a failed adopt: nothing comes back', async () => {
    setItem.mockRejectedValue(new Error('keystore'));
    await adoptTokens(NEW);
    await clearTokens();
    expect(await loadTokens()).toBeNull();
    setItem.mockImplementation(mockWriteEntry);
    setItem.mockClear();
    await saveUnsaved();
    expect(setItem).not.toHaveBeenCalled();
    expect(mockStore.has('zn.tokens')).toBe(false);
  });

  it('a slow save that settles after clearTokens leaves no entry behind (ordering)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    setItem.mockImplementationOnce(async (key, value) => {
      await gate;
      await mockWriteEntry(key, value);
    });
    const saving = saveTokens(OLD);
    const clearing = clearTokens();
    release();
    await Promise.all([saving, clearing]);
    expect(mockStore.has('zn.tokens')).toBe(false);
    expect(await loadTokens()).toBeNull();
  });

  it('a slow save that settles after clearTokens does not bring the access token back from memory', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    setItem.mockImplementationOnce(async (key, value) => {
      await gate;
      await mockWriteEntry(key, value);
    });
    const saving = saveTokens(OLD);
    const clearing = clearTokens();
    release();
    await Promise.all([saving, clearing]);
    expect(await loadAccessToken()).toBeNull();
  });

  it('two saveUnsaved calls in parallel store the pair once and never a null', async () => {
    setItem.mockRejectedValue(new Error('keystore'));
    await adoptTokens(NEW);
    setItem.mockImplementation(mockWriteEntry);
    setItem.mockClear();
    await Promise.all([saveUnsaved(), saveUnsaved()]);
    expect(mockStore.get('zn.tokens')).toBe(JSON.stringify(NEW));
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it('clearTokens removes the old-layout entries too, so nothing comes back', async () => {
    mockStore.set('zn.accessToken', 'oa');
    mockStore.set('zn.refreshToken', 'or');
    await clearTokens();
    expect(mockStore.has('zn.accessToken')).toBe(false);
    expect(mockStore.has('zn.refreshToken')).toBe(false);
    expect(await loadTokens()).toBeNull();
  });
});
