import { useEffect, useRef } from 'react';

import { useWebcam } from '../hooks/useWebcam';
import { detectFaces } from '../lib/faceapi';
import { drawResults } from '../lib/draw';

const FPS_SAMPLE_MS = 500;

export default function WebcamDetector({ active, modelsReady, settings, onStats }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // Settings and the stats callback live in refs so that toggling a checkbox or
  // dragging a slider updates the running loop instead of tearing it down and
  // restarting the camera.
  const settingsRef = useRef(settings);
  const onStatsRef = useRef(onStats);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    onStatsRef.current = onStats;
  }, [onStats]);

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
    let lastFaceCount = -1;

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
          let results = [];

          try {
            results = await detectFaces(video, {
              inputSize: current.inputSize,
              scoreThreshold: current.scoreThreshold,
              withLandmarks: current.showLandmarks
            });
          } catch (err) {
            if (!cancelled) console.error('[face-api] detection failed', err);
          }

          if (cancelled) break;

          drawResults(canvas, results, { mirrored: current.mirrored });

          frames += 1;
          const now = performance.now();
          let resampled = false;
          if (now - sampleStart >= FPS_SAMPLE_MS) {
            fps = Math.round((frames * 1000) / (now - sampleStart));
            frames = 0;
            sampleStart = now;
            resampled = true;
          }

          // Repaint the readout on each fps sample, and immediately whenever a
          // face enters or leaves the frame.
          if (resampled || results.length !== lastFaceCount) {
            lastFaceCount = results.length;
            onStatsRef.current({ fps, faces: results.length });
          }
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
