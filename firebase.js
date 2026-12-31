/**
 * Firebase v10 Modular SDK (via CDN) & Daily Leaderboard Storage for Ski Downrush.
 *
 * Security note:
 *   Never commit Firebase Admin service account keys (`serviceAccountKey.json`)
 *   or private tokens. Firebase Web SDK config values below are public client
 *   identifiers — protect your Firestore collection with strict Security Rules.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyBg4ZDtNpOc3NhiLjBsStltE0VS-Id1Cx0",
  authDomain: "skiing-game.firebaseapp.com",
  projectId: "skiing-game",
  storageBucket: "skiing-game.firebasestorage.app",
  messagingSenderId: "793072632946",
  appId: "1:793072632946:web:8ee58125fd6c09b0f22eeb"
};

function hasValidConfig(cfg) {
  return Boolean(
    cfg &&
      typeof cfg.apiKey === 'string' &&
      cfg.apiKey.trim().length > 0 &&
      typeof cfg.projectId === 'string' &&
      cfg.projectId.trim().length > 0,
  );
}

let app = null;
let db = null;

if (hasValidConfig(firebaseConfig)) {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

export { initializeApp, app, db };

export function isFirebaseConfigured() {
  return Boolean(db);
}

const LOCAL_LB_PREFIX = 'ski-downrush:leaderboard:';

function sanitizeDateKey(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : new Date().toISOString().slice(0, 10);
}

function sanitizeSkierName(name) {
  const cleaned = String(name ?? '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 24);
  return cleaned || 'Alpine Skier';
}

/**
 * Compacts ghost keyframes (~15 Hz) into small fixed-precision arrays so runs
 * fit comfortably inside Firestore documents and localStorage.
 */
function compactGhostPoints(ghostPoints) {
  if (!Array.isArray(ghostPoints)) return [];
  const maxSamples = 2400; // Covers up to 160 seconds at 15 Hz
  const step = ghostPoints.length > maxSamples ? Math.ceil(ghostPoints.length / maxSamples) : 1;
  const out = [];

  for (let i = 0; i < ghostPoints.length; i += step) {
    const pt = ghostPoints[i];
    if (!pt || typeof pt.t !== 'number') continue;
    out.push({
      t: Math.round(pt.t * 1000) / 1000,
      x: Math.round(pt.x * 100) / 100,
      y: Math.round(pt.y * 100) / 100,
      z: Math.round(pt.z * 100) / 100,
      s: Math.round((pt.s ?? 0) * 10) / 10,
      l: Math.round((pt.l ?? 0) * 1000) / 1000,
      h: Math.round((pt.h ?? 0) * 1000) / 1000,
    });
  }
  return out;
}

function readLocalLeaderboard(dateKey) {
  try {
    const raw = window.localStorage.getItem(LOCAL_LB_PREFIX + dateKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLeaderboard(dateKey, entries) {
  try {
    window.localStorage.setItem(LOCAL_LB_PREFIX + dateKey, JSON.stringify(entries.slice(0, 10)));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

/**
 * Submits a completed daily run with compact ghost replay data to Firestore
 * (and local daily cache as fallback when Firebase config is still blank).
 */
export async function submitRun(date, name, time, ghostPoints = [], splits = []) {
  const dateKey = sanitizeDateKey(date);
  const cleanName = sanitizeSkierName(name);
  const cleanTime = Math.round(Number(time) * 1000) / 1000;

  if (!Number.isFinite(cleanTime) || cleanTime <= 0) {
    throw new Error('Invalid run time.');
  }

  const compactGhost = compactGhostPoints(ghostPoints);
  const cleanSplits = Array.isArray(splits)
    ? splits.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null))
    : [];

  const localEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    time: cleanTime,
    splits: cleanSplits,
    ghostPoints: compactGhost,
    source: db ? 'firestore' : 'local',
    createdAt: Date.now(),
  };

  if (db) {
    const runsRef = collection(db, 'leaderboards', dateKey, 'runs');
    const docRef = await addDoc(runsRef, {
      date: dateKey,
      name: cleanName,
      time: cleanTime,
      splits: cleanSplits,
      ghostPoints: compactGhost,
      createdAt: serverTimestamp(),
    });
    localEntry.id = docRef.id;
    return localEntry;
  }

  // Fallback when firebaseConfig placeholder has not yet been populated
  const existing = readLocalLeaderboard(dateKey);
  existing.push(localEntry);
  existing.sort((a, b) => a.time - b.time);
  writeLocalLeaderboard(dateKey, existing);
  return localEntry;
}

/**
 * Fetches the Top 10 fastest runs (including ghost replay data) for a given
 * daily date (YYYY-MM-DD) from Firestore, falling back to local cache if unconfigured.
 */
export async function getLeaderboard(date) {
  const dateKey = sanitizeDateKey(date);

  if (db) {
    try {
      const runsRef = collection(db, 'leaderboards', dateKey, 'runs');
      const topQuery = query(runsRef, orderBy('time', 'asc'), limit(10));
      const snapshot = await getDocs(topQuery);
      const runs = [];

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (typeof data.time === 'number' && Number.isFinite(data.time)) {
          runs.push({
            id: docSnap.id,
            name: sanitizeSkierName(data.name),
            time: data.time,
            splits: Array.isArray(data.splits) ? data.splits : [],
            ghostPoints: Array.isArray(data.ghostPoints) ? data.ghostPoints : [],
            source: 'firestore',
          });
        }
      });

      return runs;
    } catch {
      // Gracefully fall back to local cache if network/Firestore rules reject read
      return readLocalLeaderboard(dateKey);
    }
  }

  return readLocalLeaderboard(dateKey);
}
