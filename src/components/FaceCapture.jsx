import { useEffect, useRef, useState } from 'react';

import { useWebcam } from '../hooks/useWebcam';
import { detectFaces } from '../lib/faceapi';
import { drawResults } from '../lib/draw';

/** A face smaller than this fraction of the frame width is too far away. */
const MIN_FACE_RATIO = 0.15;
const MIN_SCORE = 0.6;

/**
 * Camera view that captures face descriptors on demand.
 *
 * The parent triggers a capture by incrementing `captureSignal`; the loop then
 * collects `samples` descriptors from consecutive good frames and hands them
 * back through `onCaptured`. Gating on quality here rather than at the server
 * keeps bad enrolments out of the database in the first place.
 */
export default function FaceCapture({
  active,
  modelsReady,
  samples,
  captureSignal,
  onCaptured,
  onQualityChange
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const pendingRef = useRef(null);
  const onCapturedRef = useRef(onCaptured);
  const onQualityRef = useRef(onQualityChange);
  const samplesRef = useRef(samples);

  const [quality, setQuality] = useState('idle');
  const [progress, setProgress] = useState(null);

  useEffect(() => { onCapturedRef.current = onCaptured; }, [onCaptured]);
  useEffect(() => { onQualityRef.current = onQualityChange; }, [onQualityChange]);
  useEffect(() => { samplesRef.current = samples; }, [samples]);

  useEffect(() => {
    if (captureSignal > 0) {
      pendingRef.current = { collected: [] };
      setProgress({ collected: 0, needed: samplesRef.current });
    }
  }, [captureSignal]);

  const { status, error } = useWebcam(videoRef, active);
  const running = status === 'live' && modelsReady;

  useEffect(() => {
    if (!running) {
      setQuality('idle');
      return undefined;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return undefined;

    let cancelled = false;
    let rafId = 0;
    let lastQuality = null;

    const nextFrame = () =>
      new Promise((resolve) => {
        rafId = requestAnimationFrame(resolve);
      });

    const loop = async () => {
      while (!cancelled) {
        if (video.readyState >= 2 && video.videoWidth > 0) {
          if (canvas.width !== video.videoWidth) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          let results = [];
          try {
            results = await detectFaces(video, {
              inputSize: 416,
              scoreThreshold: 0.5,
              withLandmarks: true,
              withDescriptors: true
            });
          } catch (err) {
            if (!cancelled) console.error('[face-api] detection failed', err);
          }
          if (cancelled) break;

          const verdict = assess(results, canvas.width);
          if (verdict !== lastQuality) {
            lastQuality = verdict;
            setQuality(verdict);
            if (onQualityRef.current) onQualityRef.current(verdict);
          }

          drawResults(canvas, results, { mirrored: true, showLandmarks: false, recognising: false });

          if (pendingRef.current && verdict === 'ready') {
            const pending = pendingRef.current;
            pending.collected.push(results[0].descriptor);
            setProgress({ collected: pending.collected.length, needed: samplesRef.current });

            if (pending.collected.length >= samplesRef.current) {
              pendingRef.current = null;
              setProgress(null);
              onCapturedRef.current(pending.collected);
            }
          }
        }

        await nextFrame();
      }
    };

    loop();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      pendingRef.current = null;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [running]);

  return (
    <div className="stage">
      <div className="stage__frame">
        <video ref={videoRef} className="stage__video is-mirrored" playsInline muted autoPlay />
        <canvas ref={canvasRef} className="stage__canvas" />

        {!active && <Overlay title="Camera is off" detail="Start the camera to continue." />}
        {active && status === 'starting' && (
          <Overlay title="Starting camera…" detail="Allow camera access when prompted." />
        )}
        {active && status === 'live' && !modelsReady && (
          <Overlay title="Loading models…" detail="Fetching the recognition network." />
        )}
        {active && status === 'error' && (
          <Overlay tone="error" title="Camera unavailable" detail={describeCameraError(error)} />
        )}
      </div>

      <p className={`quality quality--${quality}`}>
        {progress
          ? `Hold still — capturing ${progress.collected}/${progress.needed}`
          : QUALITY_TEXT[quality]}
      </p>
    </div>
  );
}

const QUALITY_TEXT = {
  idle: 'Camera off.',
  'no-face': 'No face detected — look at the camera.',
  multiple: 'More than one face in frame — only one person, please.',
  'too-far': 'Move closer to the camera.',
  'low-confidence': 'Hold steady — face not clearly visible.',
  ready: 'Face detected and clear.'
};

/** Decides whether the current frame is good enough to enrol or verify from. */
function assess(results, frameWidth) {
  if (!results.length) return 'no-face';
  if (results.length > 1) return 'multiple';

  const only = results[0];
  if (!only.descriptor) return 'low-confidence';
  if (only.detection.score < MIN_SCORE) return 'low-confidence';
  if (only.detection.box.width / frameWidth < MIN_FACE_RATIO) return 'too-far';
  return 'ready';
}

function Overlay({ title, detail, tone }) {
  return (
    <div className={`overlay${tone === 'error' ? ' overlay--error' : ''}`}>
      <p className="overlay__title">{title}</p>
      <p className="overlay__detail">{detail}</p>
    </div>
  );
}

function describeCameraError(error) {
  if (!error) return 'Unknown error.';
  switch (error.name) {
    case 'NotAllowedError':
      return 'Permission was denied. Allow camera access and try again.';
    case 'NotFoundError':
      return 'No camera device was found.';
    case 'NotReadableError':
      return 'The camera is already in use by another application.';
    default:
      return error.message || String(error);
  }
}
