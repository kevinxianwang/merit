const frameSize = 640;

export class Camera {
  constructor(onFrame, onLoss) {
    this.onFrame = onFrame;
    this.onLoss = onLoss;
    this.canvas = document.createElement('canvas');
    this.generation = 0;
  }

  attach(video) {
    if (!video || !this.stream || this.video === video) return;
    this.detachVideo();
    this.video = video;
    video.srcObject = this.stream;
    video.play().catch(() => {});
    if (!this.reader) this.observeVideo(video, this.generation);
  }

  async open() {
    if (this.stream) return true;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access needs HTTPS or localhost.');
    const generation = ++this.generation;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{ facingMode:'environment', width:{ideal:960}, height:{ideal:540}, frameRate:{ideal:15,max:24} }
    });
    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop());
      return false;
    }
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      this.stop();
      throw new Error('The camera is unavailable.');
    }
    track.addEventListener('ended', () => {
      if (generation === this.generation) this.onLoss();
    });
    if (typeof window.MediaStreamTrackProcessor === 'function') {
      try {
        const reader = new window.MediaStreamTrackProcessor({track, maxBufferSize:1}).readable.getReader();
        this.reader = reader;
        void this.readFrames(reader, generation);
        return true;
      } catch { /* Fall back to decoded video when the track processor is unavailable. */ }
    }
    return true;
  }

  async readFrames(reader, generation) {
    let timestamp;
    try {
      while (generation === this.generation) {
        const {value:frame, done} = await reader.read();
        if (done) break;
        try {
          if (generation === this.generation && frame.timestamp !== timestamp) {
            timestamp = frame.timestamp;
            this.onFrame(frame, frame.displayWidth, frame.displayHeight);
          }
        } finally { frame.close(); }
      }
    } catch { /* Loss below ends the active interval. */ }
    if (generation === this.generation) this.onLoss();
  }

  observeVideo(video, generation) {
    if (typeof video.requestVideoFrameCallback !== 'function') return;
    let previous;
    const receive = (_, metadata) => {
      if (generation !== this.generation || video !== this.video) return;
      if (metadata.mediaTime !== previous && metadata.width && metadata.height) {
        previous = metadata.mediaTime;
        this.onFrame(video, video.videoWidth, video.videoHeight);
      }
      if (generation === this.generation && video === this.video) this.callbackId = video.requestVideoFrameCallback(receive);
    };
    this.callbackId = video.requestVideoFrameCallback(receive);
  }

  compress(frame, width, height) {
    const scale = Math.min(1, frameSize / width);
    const {canvas} = this;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d', {alpha:false}).drawImage(frame, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('Could not encode a camera frame.')), 'image/jpeg', 0.68
    ));
  }

  detachVideo() {
    if (this.callbackId != null) this.video?.cancelVideoFrameCallback?.(this.callbackId);
    if (this.video) this.video.srcObject = null;
    this.callbackId = null;
    this.video = null;
  }

  stop() {
    this.generation++;
    this.reader?.cancel().catch(() => {});
    this.reader = null;
    this.detachVideo();
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
  }
}
