/**
 * Unified WebGL Canvas + Live Microphone Video Recorder.
 * Prioritizes MP4 (H.264/AAC) for native iPhone Photos / WeChat sharing,
 * with graceful WebM fallback for Android/Desktop Chrome.
 */

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

function pickMimeType(hasAudio) {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    if (!hasAudio && (mime.includes('mp4a') || mime.includes('opus'))) continue;
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function makeFilename(mimeType) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  return `palm-christmas-tree-${stamp}.${ext}`;
}

export class VideoRecorder {
  constructor(canvas) {
    this.canvas = canvas;
    this.recorder = null;
    this.chunks = [];
    this.stream = null;
    this.isRecording = false;
    this.startMs = 0;
    this.mimeType = '';
    this.hasAudio = false;
    this._stopResolve = null;
  }

  start({ audioTrack = null, fps = 30, bitrate = 6_000_000 } = {}) {
    if (this.isRecording) return false;
    if (!this.canvas.captureStream) {
      throw new Error('当前浏览器不支持画布录制');
    }

    const canvasStream = this.canvas.captureStream(fps);
    const tracks = [...canvasStream.getVideoTracks()];
    this.hasAudio = Boolean(audioTrack && audioTrack.readyState === 'live');
    if (this.hasAudio) {
      tracks.push(audioTrack);
    }

    this.stream = new MediaStream(tracks);
    this.mimeType = pickMimeType(this.hasAudio);
    const opts = { videoBitsPerSecond: bitrate };
    if (this.mimeType) opts.mimeType = this.mimeType;

    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream, opts);
    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };
    this.recorder.onstop = () => {
      const actualMime = this.recorder?.mimeType || this.mimeType || 'video/webm';
      const blob = new Blob(this.chunks, { type: actualMime });
      const durationSec = Math.max(0.1, (performance.now() - this.startMs) / 1000);
      const url = URL.createObjectURL(blob);
      const filename = makeFilename(actualMime);

      // Stop canvas capture tracks ONLY (never stop live microphone track managed by CameraManager)
      for (const t of canvasStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }

      this.isRecording = false;
      this.recorder = null;
      this.stream = null;

      if (this._stopResolve) {
        const res = this._stopResolve;
        this._stopResolve = null;
        res({ blob, url, filename, mimeType: actualMime, durationSec, hasAudio: this.hasAudio });
      }
    };

    this.startMs = performance.now();
    this.isRecording = true;
    this.recorder.start(200);
    return true;
  }

  getElapsedSec() {
    if (!this.isRecording) return 0;
    return (performance.now() - this.startMs) / 1000;
  }

  stop() {
    if (!this.isRecording || !this.recorder) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      this._stopResolve = resolve;
      try {
        if (this.recorder.state === 'recording' && typeof this.recorder.requestData === 'function') {
          try {
            this.recorder.requestData();
          } catch {
            // ignore
          }
        }
        this.recorder.stop();
      } catch (err) {
        console.warn('[VideoRecorder] stop error:', err);
        this.isRecording = false;
        this._stopResolve = null;
        resolve(null);
      }
    });
  }
}

export function canShareFile(blob, filename) {
  if (!navigator.canShare || !navigator.share) return false;
  try {
    const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareOrDownloadVideo(blob, filename, { forceDownload = false } = {}) {
  if (!forceDownload && canShareFile(blob, filename)) {
    const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
    try {
      await navigator.share({
        files: [file],
        title: '掌心圣诞树',
      });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // fallback to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
  return 'downloaded';
}
