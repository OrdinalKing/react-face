// Resolved by webpack to the `faceapi` global defined by public/vendor/face-api.js.
import * as faceapi from '@vladmandic/face-api';

const MODEL_URL = '/models';

let loadPromise = null;

/**
 * Selects a TF.js backend and loads the two networks we need:
 * the tiny face detector (boxes) and the 68-point landmark net.
 * Safe to call repeatedly -- the work happens once.
 */
export function loadModels() {
  if (!loadPromise) {
    loadPromise = initBackend()
      .then(() =>
        Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          // produces the 128-d descriptor that face IDs are derived from
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
        ])
      )
      .then(() => faceapi.tf.getBackend());
  }
  return loadPromise;
}

function initBackend() {
  return faceapi.tf
    .setBackend('webgl')
    .then(() => faceapi.tf.ready())
    .catch(() => faceapi.tf.setBackend('cpu').then(() => faceapi.tf.ready()));
}

/**
 * Runs one detection pass over the current video frame.
 * Returns an array of { detection, landmarks, descriptor }, where landmarks and
 * descriptor are null when the corresponding stage is switched off.
 *
 * Descriptors require landmarks: the recognition net needs the face aligned to
 * its landmarks before it can produce a comparable embedding.
 */
export function detectFaces(video, options) {
  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize: options.inputSize,
    scoreThreshold: options.scoreThreshold
  });

  const task = faceapi.detectAllFaces(video, detectorOptions);

  if (!options.withLandmarks && !options.withDescriptors) {
    return task.then((detections) =>
      detections.map((detection) => ({ detection, landmarks: null, descriptor: null }))
    );
  }

  if (!options.withDescriptors) {
    return task.withFaceLandmarks().then((results) =>
      results.map((result) => ({
        detection: result.detection,
        landmarks: result.landmarks,
        descriptor: null
      }))
    );
  }

  return task.withFaceLandmarks().withFaceDescriptors();
}

export { faceapi };
