import { durationMs, frameGapMs } from './domain.js';
import { Camera } from './capture.js';

const timerGapMs = 6_000;
const frameEveryMs = 5_000;
const now = () => ({mono:performance.now(), wall:Date.now()});
const mobile = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function timeGap(old, current, limit) {
  return current.mono - old.mono >= limit || current.wall - old.wall >= limit;
}

async function lockStudent(studentId) {
  if (!navigator.locks) return {release:() => {}, webLock:false};
  return new Promise((resolve, reject) => {
    navigator.locks.request('merit-study:' + studentId, {ifAvailable:true}, lock => {
      if (!lock) return reject(new Error('This student has a session open in another tab.'));
      return new Promise(release => resolve({release, webLock:true}));
    }).catch(reject);
  });
}

export class Study {
  constructor(store, update, tick) {
    this.store = store;
    this.update = update;
    this.tick = tick;
    this.token = crypto.randomUUID();
    this.resetUI();
    this.writes = Promise.resolve();
    this.camera = new Camera((...frame) => this.onFrame(...frame), () => this.cameraLost());
    document.addEventListener('visibilitychange', () => this.visibility());
    window.addEventListener('focus', () => this.verifyTime());
    window.addEventListener('pagehide', () => { void this.leave(true); });
    window.addEventListener('pageshow', event => {
      if (event.persisted && this.studentId && !this.record) void this.select(this.studentId);
    });
    document.addEventListener('freeze', () => { void this.pause('The browser suspended Merit.'); });
    setInterval(() => this.pulse(), 500);
  }

  resetUI() {
    this.subject = 'Math';
    this.mode = 'timer';
    this.message = '';
    this.record = null;
    this.recapped = null;
    this.busy = false;
    this.blocked = false;
    this.failedFinish = false;
    this.anchor = null;
  }

  async select(studentId) {
    await this.leave(true, true);
    this.resetUI();
    this.studentId = studentId;
    if (!studentId) return;
    await this.recover(false);
  }

  async recover(showEmpty = true) {
    this.blocked = false;
    this.message = '';
    try {
      const saved = await this.store.getActive(this.studentId);
      if (!saved) {
        if (showEmpty) this.message = 'You can start a new session.';
        return;
      }
      if (this.store.cloud) saved.mode = saved.runMode = 'timer';
      this.lock = await lockStudent(this.studentId);
      const recovered = {...saved, owner:this.token, state:'paused', updatedAt:Date.now()};
      await this.store.claimActive(recovered, {recover:true, webLock:this.lock.webLock});
      this.record = recovered;
      this.subject = saved.subject;
      this.mode = saved.runMode;
      this.message = 'Study paused after leaving this page or an interruption. Resume when you are ready.';
    } catch (error) {
      this.unlock();
      this.blocked = true;
      this.message = error.message;
    } finally {
      this.update();
    }
  }

  unlock() {
    this.lock?.release();
    this.lock = null;
  }

  queue(write) {
    const result = this.writes.then(write);
    this.writes = result.catch(() => {});
    return result;
  }

  snapshot(state = this.record.state) {
    const intervals = this.anchor ? [...this.record.intervals, [this.anchor.wall, this.segmentEnd()]] : this.record.intervals;
    return {...this.record, state, intervals, updatedAt:Date.now()};
  }

  segmentEnd() {
    return this.anchor.wall + Math.max(0, this.lastGood.mono - this.anchor.mono);
  }

  elapsed() {
    return !this.record ? 0 : durationMs(this.snapshot().intervals);
  }

  mount(video) {
    this.camera.attach(video);
  }

  async chooseMode(mode) {
    if (this.store.cloud || this.busy || this.record) return;
    this.message = '';
    this.mode = mode;
    if (mode === 'timer') {
      this.camera.stop();
      this.update();
      return;
    }
    this.busy = true;
    this.update();
    try {
      await this.camera.open();
    } catch (error) {
      this.mode = 'timer';
      this.message = this.cameraMessage(error);
    } finally {
      this.busy = false;
      this.update();
    }
  }

  cameraMessage(error) {
    return (error.name === 'NotAllowedError' ? 'Camera permission was denied.' : 'The camera is unavailable.') +
      ' Timer only earns points at the same rate.';
  }

  async start() {
    if (this.busy || this.record || this.blocked || document.hidden) return;
    this.busy = true;
    this.message = '';
    this.update();
    try {
      this.lock = await lockStudent(this.studentId);
      if (this.mode === 'timelapse' && !(await this.camera.open())) return this.unlock();
      if (document.hidden) { this.camera.stop(); return this.unlock(); }
      const stamp = now();
      const record = {id:crypto.randomUUID(), studentId:this.studentId, owner:this.token, subject:this.subject,
        mode:this.mode, runMode:this.mode, start:stamp.wall, end:null, intervals:[], sequence:0, updatedAt:stamp.wall,
        state:'paused'};
      await this.store.claimActive(record);
      this.record = record;
      await this.begin();
    } catch (error) {
      this.camera.stop();
      if (!this.record) this.unlock();
      this.message = 'Could not start study. ' + (error.name === 'QuotaExceededError' ? 'Browser storage is full.' : error.message);
      if (this.mode === 'timelapse') this.mode = 'timer';
    } finally {
      this.busy = false;
      this.update();
    }
  }

  async begin() {
    if (document.hidden) {
      this.camera.stop();
      this.message = 'Study is paused. Return here to resume.';
      return;
    }
    this.anchor = now();
    this.lastGood = this.anchor;
    this.lastSave = this.anchor.mono;
    this.lastFrameSaved = -Infinity;
    this.record.state = 'running';
    const snapshot = this.snapshot('running');
    await this.queue(() => this.store.checkpoint(snapshot)).catch(error => this.storageFailure(error));
    if (this.anchor) void this.keepAwake();
  }

  async resume(timerOnly = false) {
    if (this.busy || !this.record || this.anchor || this.failedFinish || document.hidden) return;
    this.message = '';
    this.busy = true;
    this.update();
    try {
      if (timerOnly) {
        this.mode = 'timer';
        this.record.runMode = 'timer';
      }
      if (this.record.runMode === 'timelapse' && !(await this.camera.open())) return;
      await this.begin();
    } catch (error) {
      this.camera.stop();
      this.message = this.cameraMessage(error);
    } finally {
      this.busy = false;
      this.update();
    }
  }

  async keepAwake() {
    if (!navigator.wakeLock || document.hidden || this.wakeLock || this.wakeRequest) return;
    const anchor = this.anchor;
    this.wakeRequest = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!this.anchor || this.anchor !== anchor || document.hidden) await lock.release();
      else {
        this.wakeLock = lock;
        lock.addEventListener('release', () => { if (this.wakeLock === lock) this.wakeLock = null; });
      }
    } catch { /* The timer remains usable without a wake lock. */ }
    finally { this.wakeRequest = false; }
  }

  stopHardware() {
    this.camera.stop();
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  verifyTime(stamp = now()) {
    if (!this.anchor) return false;
    const cameraMode = this.record.runMode === 'timelapse';
    if (timeGap(this.lastGood, stamp, cameraMode ? frameGapMs : timerGapMs)) {
      void this.pause(cameraMode ? 'Camera frames stopped arriving. Study paused at the last fresh frame.' :
        'The browser suspended the timer. Resume to keep studying.', false);
      return false;
    }
    return true;
  }

  async pause(message = 'Study is paused.', countCurrent = true, release = false) {
    if (!this.record) return true;
    let snapshot;
    if (this.anchor) {
      const stamp = now();
      if (countCurrent && this.record.runMode === 'timer' && !timeGap(this.lastGood, stamp, timerGapMs)) this.lastGood = stamp;
      snapshot = this.snapshot('paused');
      this.record = snapshot;
      this.anchor = null;
      this.stopHardware();
      this.message = message;
      this.update();
    } else if (release) {
      snapshot = this.snapshot('paused');
    }
    if (snapshot) {
      try {
        await this.queue(() => this.store.checkpoint(snapshot, release));
      } catch {
        this.message = 'Study is paused. Storage could not checkpoint the latest progress. You can retry finishing this session.';
        this.update();
        return false;
      }
    }
    return true;
  }

  async leave(release = false, requireCheckpoint = false) {
    this.stopHardware();
    if (this.record) {
      const saved = await this.pause('Study paused when you left Study.', true, release);
      if (!saved && requireCheckpoint) throw new Error('Merit could not checkpoint this session. Return to Study to finish or retry.');
    }
    if (release) {
      this.record = null;
      this.unlock();
    }
  }

  visibility() {
    if (document.hidden) {
      if (this.anchor && (mobile() || this.record.runMode === 'timer')) void this.pause('Study paused when Merit went into the background.');
      else if (!this.record && this.camera.stream) {
        this.stopHardware();
        this.update();
      }
    } else if (this.verifyTime()) {
      void this.keepAwake();
    }
  }

  pulse() {
    const stamp = now();
    if (this.verifyTime(stamp)) {
      if (this.record.runMode === 'timer') this.lastGood = stamp;
      this.tick(this.elapsed());
      if (stamp.mono - this.lastSave >= 2_000) {
        this.lastSave = stamp.mono;
        const snapshot = this.snapshot();
        void this.queue(() => this.store.checkpoint(snapshot)).catch(error => this.storageFailure(error));
      }
    } else if (this.record && !this.lock?.webLock && !this.busy && stamp.mono - (this.lastSave ?? 0) >= 4_000) {
      this.lastSave = stamp.mono;
      const snapshot = this.snapshot();
      void this.queue(() => this.store.checkpoint(snapshot)).catch(error => this.storageFailure(error));
    }
  }

  onFrame(frame, width, height) {
    if (!this.anchor || this.record.runMode !== 'timelapse') return;
    const stamp = now();
    if (!this.verifyTime(stamp)) return;
    this.lastGood = stamp;
    if (stamp.mono - this.lastFrameSaved < frameEveryMs || this.encoding) return;
    this.lastFrameSaved = stamp.mono;
    this.encoding = true;
    const snapshot = this.snapshot();
    const sequence = this.record.sequence++;
    snapshot.sequence = this.record.sequence;
    const current = this.anchor;
    // Enqueue before compressing so a later checkpoint cannot race an older frame write.
    let encoded;
    try { encoded = this.camera.compress(frame, width, height); }
    catch (error) { encoded = Promise.reject(error); }
    void this.queue(async () => this.store.saveFrame(snapshot, sequence, await encoded))
      .catch(error => { if (this.anchor === current) this.storageFailure(error); })
      .finally(() => { this.encoding = false; });
  }

  cameraLost() {
    if (this.anchor) {
      void this.pause('The camera disconnected. Study paused at the last fresh frame.', false);
    } else {
      this.stopHardware();
      this.message = 'The camera disconnected. You can use Timer only.';
      this.mode = 'timer';
      this.update();
    }
  }

  storageFailure(error) {
    if (!this.anchor) return;
    const explanation = error.name === 'QuotaExceededError' ? 'Browser storage is full.' : 'Browser storage could not save progress.';
    void this.pause(explanation + ' Study is paused. Try Timer only or finish to retry saving.', false);
  }

  async finish() {
    if (!this.record || this.busy) return;
    this.busy = true;
    try {
      await this.pause('Saving your session…');
      this.stopHardware();
      this.record.end ??= Date.now();
      const snapshot = this.snapshot('paused');
      this.recapped = await this.queue(() => this.store.finishSession(snapshot));
      this.record = null;
      this.failedFinish = false;
      this.unlock();
      this.message = '';
    } catch {
      this.failedFinish = true;
      this.message = this.store.cloud ? 'Your session is still on this device. Check your connection and retry Finish.' : 'Your session could not be saved. Progress is still here. Free browser storage and retry Finish.';
    } finally {
      this.busy = false;
      this.update(true);
    }
  }
}
