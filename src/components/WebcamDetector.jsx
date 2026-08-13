import { useEffect, useRef } from 'react';

import { useWebcam } from '../hooks/useWebcam';
import { detectFaces } from '../lib/faceapi';
import { drawResults } from '../lib/draw';
import { matchFace, formatFaceId, averageDescriptors } from '../lib/faceRegistry';

const FPS_SAMPLE_MS = 500;

/** Frames averaged together when enrolling a new face. */
const ENROL_SAMPLES = 10;

export default function WebcamDetector({
  active,
  modelsReady,
  settings,
  registry,
  enrolSignal,
  onStats,
  onFaces,
  onEnrolProgress,
  onEnrolComplete
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // Everything the loop reads lives in a ref, so changing a setting or adding a
  // face updates the running loop instead of tearing down the camera.
  const settingsRef = useRef(settings);
  const registryRef = useRef(registry);
  const onStatsRef = useRef(onStats);
  const onFacesRef = useRef(onFaces);
  const onEnrolProgressRef = useRef(onEnrolProgress);
  const onEnrolCompleteRef = useRef(onEnrolComplete);
  const pendingEnrolRef = useRef(null);

  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { registryRef.current = registry; }, [registry]);
  useEffect(() => { onStatsRef.current = onStats; }, [onStats]);
  useEffect(() => { onFacesRef.current = onFaces; }, [onFaces]);
  useEffect(() => { onEnrolProgressRef.current = onEnrolProgress; }, [onEnrolProgress]);
  useEffect(() => { onEnrolCompleteRef.current = onEnrolComplete; }, [onEnrolComplete]);

  // An incrementing signal from App starts a capture; the loop does the work.
  useEffect(() => {
    if (enrolSignal > 0) pendingEnrolRef.current = { samples: [] };
  }, [enrolSignal]);

  const { status, error } = useWebcam(videoRef, active);
  const running = status === 'live' && modelsReady;

  useEffect(() => {
    if (!running) return undefined;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return undefined;

    let cancelled = false;
    let rafId = 0;
    let frames = 0;
    let sampleStart = performance.now();
    let fps = 0;
    let lastFaceSignature = null;

    const nextFrame = () =>
      new Promise((resolve) => {
        rafId = requestAnimationFrame(resolve);
      });

    const loop = async () => {
      while (!cancelled) {
        const ready = video.readyState >= 2 && video.videoWidth > 0;

        if (ready) {
          if (canvas.width !== video.videoWidth) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          const current = settingsRef.current;
          const recognising = current.recognise;
          let results = [];

          try {
            results = await detectFaces(video, {
              inputSize: current.inputSize,
              scoreThreshold: current.scoreThreshold,
              // landmarks are a prerequisite for descriptors, so compute them
              // whenever we are recognising even if they are not being drawn
              withLandmarks: current.showLandmarks || recognising,
              withDescriptors: recognising
            });
          } catch (err) {
            if (!cancelled) console.error('[face-api] detection failed', err);
          }

          if (cancelled) break;

          const annotated = recognising
            ? results.map((result) => identify(result, registryRef.current, current.matchThreshold))
            : results.map((result) => ({ ...result, faceId: null, label: null, distance: NaN }));

          if (recognising) collectEnrolSample(pendingEnrolRef, annotated, onEnrolProgressRef, onEnrolCompleteRef);

          drawResults(canvas, annotated, {
            mirrored: current.mirrored,
            showLandmarks: current.showLandmarks,
            recognising
          });

          // Push the visible identities up only when they actually change,
          // otherwise this would re-render React on every single frame.
          const signature = annotated.map((r) => r.rawId || 'unknown').sort().join('|');
          if (signature !== lastFaceSignature) {
            lastFaceSignature = signature;
            onFacesRef.current(
              annotated.map((r) => ({
                id: r.rawId,
                display: r.faceId,
                label: r.label,
                distance: r.distance
              }))
            );
          }

          frames += 1;
          const now = performance.now();
          let resampled = false;
          if (now - sampleStart >= FPS_SAMPLE_MS) {
            fps = Math.round((frames * 1000) / (now - sampleStart));
            frames = 0;
            sampleStart = now;
            resampled = true;
          }
          if (resampled) onStatsRef.current({ fps, faces: annotated.length });
        }

        await nextFrame();
      }
    };

    loop();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      onStatsRef.current({ fps: 0, faces: 0 });
      onFacesRef.current([]);
    };
  }, [running]);

  return (
    <div className="stage">
      <div className="stage__frame">
        <video
          ref={videoRef}
          className={`stage__video${settings.mirrored ? ' is-mirrored' : ''}`}
          playsInline
          muted
          autoPlay
        />
        <canvas ref={canvasRef} className="stage__canvas" />

        {!active && <Overlay title="Camera is off" detail="Press Start camera to begin detecting." />}
        {active && status === 'starting' && <Overlay title="Starting camera…" detail="Allow camera access when prompted." />}
        {active && status === 'live' && !modelsReady && <Overlay title="Loading models…" detail="Fetching the detector weights." />}
        {active && status === 'error' && (
          <Overlay tone="error" title="Camera unavailable" detail={describeCameraError(error)} />
        )}
      </div>
    </div>
  );
}

/** Attaches the matching enrolled identity (if any) to a detection result. */
function identify(result, entries, threshold) {
  if (!result.descriptor) {
    return { ...result, rawId: null, faceId: null, label: null, distance: NaN };
  }

  const { entry, distance } = matchFace(entries, result.descriptor, threshold);

  return {
    ...result,
    rawId: entry ? entry.id : null,
    faceId: entry ? formatFaceId(entry.id) : null,
    label: entry ? entry.label : null,
    distance
  };
}

/**
 * Feeds the largest visible face into an in-progress enrolment. Using the
 * largest face keeps enrolment on the person nearest the camera when several
 * are in shot.
 */
function collectEnrolSample(pendingRef, results, onProgressRef, onCompleteRef) {
  const pending = pendingRef.current;
  if (!pending) return;

  const usable = results.filter((r) => r.descriptor);
  if (!usable.length) return;

  const largest = usable.reduce((a, b) =>
    a.detection.box.area > b.detection.box.area ? a : b
  );

  pending.samples.push(largest.descriptor);
  onProgressRef.current({ collected: pending.samples.length, needed: ENROL_SAMPLES });

  if (pending.samples.length >= ENROL_SAMPLES) {
    const averaged = averageDescriptors(pending.samples);
    pendingRef.current = null;
    onProgressRef.current(null);
    onCompleteRef.current(averaged);
  }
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
      return 'Permission was denied. Allow camera access for this site and try again.';
    case 'NotFoundError':
      return 'No camera device was found.';
    case 'NotReadableError':
      return 'The camera is already in use by another application.';
    default:
      return error.message || String(error);
  }
}
