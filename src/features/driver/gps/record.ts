// What this phone tracks: the record on disk (it survives a restart) and the numbers the driver screens show (memory only).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { DriverMe, DriverSession } from '../../../api/driver';

/** The session this phone captures for, or (`on: false`) the last one: by its id or trip the phone knows that a session is its own. */
export interface TrackingRecord {
  tenantId: string;
  sessionId: string;
  tripId: string | null;
  mode: DriverSession['mode'];
  expiresAt: string;
  gps: DriverMe['gps'];
  on: boolean;
}

/** Why positions do not come (or are refused: `clock`, the phone's time is ahead) although tracking is on. */
export type TrackingProblem = 'permission' | 'precise-off' | 'services-off' | 'failed' | 'clock';

export interface TrackingStatus {
  record: TrackingRecord | null;
  problem: TrackingProblem | null;
  /** An open session of this driver that another phone started (or a lost record): offer "continue on this phone". */
  elsewhere: DriverSession | null;
  lastFixAt: number | null;
  lastUploadAt: number | null;
  /** Points on the phone that the server has not taken yet. */
  waiting: number;
  // ponytail: counted since the app started, not on disk; store it with the record if the number must survive a restart.
  dropped: number;
}

const KEY = 'zn-tracking';
const INITIAL: TrackingStatus = {
  record: null,
  problem: null,
  elsewhere: null,
  lastFixAt: null,
  lastUploadAt: null,
  waiting: 0,
  dropped: 0,
};

let status = INITIAL;
let loaded = false;
const listeners = new Set<() => void>();

export const getTracking = (): TrackingStatus => status;

export function setTracking(patch: Partial<TrackingStatus>): void {
  status = { ...status, ...patch };
  for (const listener of [...listeners]) listener();
}

export function subscribeTracking(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useTracking = (): TrackingStatus => useSyncExternalStore(subscribeTracking, getTracking, getTracking);

/** The record, read from disk once. */
export async function loadRecord(): Promise<TrackingRecord | null> {
  if (!loaded) {
    const raw = await AsyncStorage.getItem(KEY);
    // A start or stop meanwhile is newer than the disk.
    if (!loaded) {
      loaded = true;
      try {
        setTracking({ record: raw ? (JSON.parse(raw) as TrackingRecord) : null });
      } catch {
        // Unreadable: as if nothing was tracked; `me` says what is open.
      }
    }
  }
  return status.record;
}

export async function saveRecord(record: TrackingRecord | null): Promise<void> {
  loaded = true;
  setTracking({ record });
  try {
    if (record) await AsyncStorage.setItem(KEY, JSON.stringify(record));
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // Kept in memory; after a restart the open session shows as "elsewhere".
  }
}

/** Test seam. */
export function resetTrackingForTests(): void {
  status = INITIAL;
  loaded = false;
  listeners.clear();
}
