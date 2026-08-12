import { useEffect, useState } from 'react';

/**
 * Attaches a getUserMedia stream to `videoRef` while `active` is true.
 *
 * Every exit path stops the media tracks, so StrictMode's double-mounted effect
 * in development never leaves a second camera stream running.
 *
 * @returns {{ status: 'idle'|'starting'|'live'|'error', error: Error|null }}
 */
export function useWebcam(videoRef, active) {
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!active) {
      setStatus('idle');
      setError(null);
      return undefined;
    }

    let cancelled = false;
    let stream = null;

    const stop = () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
    };

    setStatus('starting');
    setError(null);

    navigator.mediaDevices
      .getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      })
      .then((mediaStream) => {
        stream = mediaStream;
        const video = videoRef.current;
        if (cancelled || !video) {
          stop();
          return undefined;
        }
        video.srcObject = mediaStream;
        return video.play().then(() => {
          if (!cancelled) setStatus('live');
        });
      })
      .catch((err) => {
        // play() rejects with AbortError when the effect is torn down mid-start,
        // which is normal under StrictMode -- not something to surface.
        if (cancelled || (err && err.name === 'AbortError')) return;
        stop();
        setStatus('error');
        setError(err);
      });

    return () => {
      cancelled = true;
      stop();
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
  }, [active, videoRef]);

  return { status, error };
}
