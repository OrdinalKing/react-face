import { faceapi } from './faceapi';

const STORAGE_KEY = 'face-registry-v1';

/**
 * Number of hex characters in a face ID. 12 hex chars = 48 bits, which is far
 * more than enough to keep IDs distinct while staying short enough to read out
 * loud or type into a booking form.
 */
const ID_LENGTH = 12;

/**
 * Descriptors for the same person land close together in 128-d space but are
 * never identical. Two faces are considered the same person below this
 * euclidean distance. 0.6 is face-api's usual suggestion; we default lower
 * because for a booking flow a false match is worse than a missed one.
 */
export const DEFAULT_MATCH_THRESHOLD = 0.5;

/**
 * Derives the hex ID from the descriptor itself, so the code is a function of
 * the face rather than a random number.
 *
 * Note this is NOT what makes the ID stable across sessions -- hashing is
 * exact, and a descriptor shifts slightly every frame, so hashing the same
 * person twice yields different digests. Stability comes from matchFace()
 * below: we hash once at enrolment, store it, and re-serve that stored ID to
 * anyone who matches. The quantisation here only keeps the digest tidy.
 */
export async function deriveFaceId(descriptor) {
  const quantised = Array.from(descriptor)
    .map((value) => value.toFixed(3))
    .join(',');

  const bytes = new TextEncoder().encode(quantised);
  const digest = await crypto.subtle.digest('SHA-256', bytes);

  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, ID_LENGTH);
}

/** `a1b2c3d4e5f6` -> `A1B2-C3D4-E5F6` */
export function formatFaceId(id) {
  return (id.match(/.{1,4}/g) || []).join('-').toUpperCase();
}

/**
 * Averaging several frames cancels out per-frame jitter, giving a descriptor
 * that sits nearer the centre of that person's cluster. This measurably
 * improves match reliability versus enrolling from a single frame.
 */
export function averageDescriptors(descriptors) {
  const total = new Float32Array(descriptors[0].length);

  descriptors.forEach((descriptor) => {
    for (let i = 0; i < descriptor.length; i += 1) total[i] += descriptor[i];
  });
  for (let i = 0; i < total.length; i += 1) total[i] /= descriptors.length;

  return total;
}

/**
 * Finds the closest enrolled face within `threshold`.
 * @returns {{ entry: object|null, distance: number }}
 */
export function matchFace(entries, descriptor, threshold) {
  let best = null;
  let bestDistance = Infinity;

  entries.forEach((entry) => {
    const distance = faceapi.euclideanDistance(descriptor, entry.descriptor);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = entry;
    }
  });

  return bestDistance <= threshold
    ? { entry: best, distance: bestDistance }
    : { entry: null, distance: bestDistance };
}

/* ---------------------------------------------------------------- storage */

export function loadRegistry() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw).map((entry) => ({
      ...entry,
      descriptor: new Float32Array(entry.descriptor)
    }));
  } catch (err) {
    console.warn('[registry] could not read stored faces', err);
    return [];
  }
}

export function saveRegistry(entries) {
  try {
    const plain = entries.map((entry) => ({
      ...entry,
      descriptor: Array.from(entry.descriptor)
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plain));
  } catch (err) {
    console.warn('[registry] could not save faces', err);
  }
}

export function makeEntry(id, descriptor, sampleCount) {
  return {
    id,
    label: '',
    descriptor,
    sampleCount,
    enrolledAt: new Date().toISOString()
  };
}
