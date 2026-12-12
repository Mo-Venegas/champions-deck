/* Reads frames out of a local video file without uploading it anywhere.

   Two ways to walk a video:
   - seek(t): exact frame at a time. Used for the short calibration pass and for review.
   - scan(): plays the file muted at high speed and samples frames with
     requestVideoFrameCallback. Continuous hardware decoding is far faster than seeking
     frame by frame. If the consumer falls behind (OCR backlog), playback pauses until it
     catches up, so no sample is lost to lag. */
(function (root) {
  'use strict';
  const CME = root.CME;

  class VideoSource {
    constructor(file) {
      this.file = file;
      /* A File from the picker, or {name, url} for a file the local server serves. */
      this.ownUrl = !file.url;
      this.url = file.url || URL.createObjectURL(file);
      const v = this.video = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.src = this.url;
      this.ready = new Promise((resolve, reject) => {
        /* 1.0.0: a file with a header and no pictures (a stream that broke off, 2026-12-08) never loads and never errors:
           give up after 30 s instead of waiting for ever */
        const stuck = setTimeout(() => reject(new Error(`"${file.name}" has no picture this browser can show (it may be a piece of a stream that broke off).`)), 30000);
        v.addEventListener('loadeddata', () => clearTimeout(stuck), { once: true });
        v.addEventListener('error', () => clearTimeout(stuck), { once: true });
        v.addEventListener('loadeddata', async () => {
          /* Some files (MediaRecorder WebM, some re-muxed exports) carry no duration. Seeking far
             past the end makes the browser find it. */
          if (!isFinite(v.duration)) {
            await new Promise(r => { v.addEventListener('durationchange', r, { once: true }); v.currentTime = 1e7; setTimeout(r, 4000); });
            v.currentTime = 0;
            await new Promise(r => { v.addEventListener('seeked', r, { once: true }); setTimeout(r, 2000); });
          }
          resolve(this);
        }, { once: true });
        /* A network error (the file moved, the server stopped) is not a decoding problem; only the
           others mean this browser can't play the video. */
        v.addEventListener('error', () => reject(new Error(v.error && v.error.code === 2
          ? `"${file.name}" could not be loaded (${v.error.message || 'network error'}).`
          : `This browser could not decode "${file.name}". iPhone recordings are usually HEVC (H.265); ` +
            'use Microsoft Edge or Chrome with hardware HEVC support, or convert the file to H.264 MP4.')), { once: true });
      });
    }
    get duration() { return this.video.duration; }
    get width() { return this.video.videoWidth; }
    get height() { return this.video.videoHeight; }

    /* Samples are handed on as a still copy of the whole frame, never the playing <video>:
       the video moves on while regions are still being cut from it, and cutting a region
       straight out of a rotated video (iPhone files are stored sideways) is unreliable in
       some browsers. Drawing the whole frame is always upright. */
    still() {
      const v = this.video, W = v.videoWidth, H = v.videoHeight;
      if (!this.canvas || this.canvas.width !== W || this.canvas.height !== H) {
        this.canvas = CME.vision.canvas(W, H);
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      }
      this.ctx.drawImage(v, 0, 0, W, H);
      return this.canvas;
    }

    seek(t) {
      const v = this.video;
      return new Promise(resolve => {
        const target = CME.clamp(t, 0, Math.max(0, v.duration - 0.05));
        if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return resolve(v);
        const done = () => {
          /* A hidden window presents no frames and throttles timers (down to one a minute),
             so there the seeked event alone has to do. */
          if (document.hidden) return resolve(v);
          /* Wait for the new frame to be presented, but never hang on it. */
          let settled = false;
          const fin = () => { if (!settled) { settled = true; resolve(v); } };
          if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(fin);
          setTimeout(fin, 120);
        };
        v.addEventListener('seeked', done, { once: true });
        /* never hang on a seek that doesn't come back (a broken file): the frame there is taken as it is */
        setTimeout(() => { v.removeEventListener('seeked', done); resolve(v); }, 8000);
        v.currentTime = target;
      });
    }

    /* onSample(video, mediaTime) is called for each sample; keep it fast (crop, fingerprint,
       enqueue). shouldWait() -> true pauses playback until it returns false. */
    scan({ from = 0, to = null, interval = 0.2, speed = 4, onSample, shouldWait = () => false, waitFor = null, onProgress, signal }) {
      const v = this.video;
      const end = to == null ? v.duration : Math.min(to, v.duration);
      const seekArgs = () => ({ end, interval, onSample, shouldWait, waitFor, onProgress, signal });
      if (!('requestVideoFrameCallback' in v) || document.hidden) return this._scanBySeek({ from, ...seekArgs() });
      return new Promise(async (resolve, reject) => {
        let next = from, stopped = false, lastFrameAt = performance.now(), waiting = false;
        const finish = () => { if (stopped) return; stopped = true; clearInterval(watchdog); document.removeEventListener('visibilitychange', onHide); v.pause(); resolve(); };
        /* Browsers stop presenting video frames when the window is hidden or minimised. Carry
           on by seeking instead of hanging: at once when the page says it is hidden, or when
           frames simply stop arriving. */
        const toSeeking = () => {
          if (stopped) return;
          stopped = true; clearInterval(watchdog); document.removeEventListener('visibilitychange', onHide); v.pause();
          if (this.onFallback) this.onFallback(next);
          this._scanBySeek({ from: next, ...seekArgs() }).then(resolve, reject);
        };
        const onHide = () => { if (document.hidden && !waiting) toSeeking(); };
        document.addEventListener('visibilitychange', onHide);
        const watchdog = setInterval(() => {
          if (stopped || waiting || performance.now() - lastFrameAt < 2500) return;
          toSeeking();
        }, 500);
        const onFrame = async (now, meta) => {
          if (stopped) return;
          lastFrameAt = performance.now();
          if (signal && signal.aborted) { finish(); return; }
          const t = meta.mediaTime;
          if (t >= next) {
            /* Falling behind: frames are arriving further apart than the sampling interval, so
               text would be missed. Slow playback down (never below real time). */
            if (next > from && t - next > interval * 1.5 && v.playbackRate > 1) {
              v.playbackRate = Math.max(1, v.playbackRate / 1.5);
              this.slowedTo = v.playbackRate;
            }
            try { onSample(this.still(), t); } catch (e) { stopped = true; v.pause(); reject(e); return; }
            next = t + interval;
            if (onProgress) onProgress(t / end);
          }
          if (t >= end - 0.01) { finish(); return; }
          if (shouldWait()) {
            waiting = true;
            v.pause();
            if (waitFor) await waitFor();
            else while (shouldWait() && !(signal && signal.aborted)) await new Promise(r => setTimeout(r, 60));
            waiting = false; lastFrameAt = performance.now();
            if (document.hidden) { toSeeking(); return; }
            if (stopped) return;
            v.play().catch(() => {});
          }
          v.requestVideoFrameCallback(onFrame);
        };
        v.addEventListener('ended', finish, { once: true });
        await this.seek(from);
        v.playbackRate = speed;
        v.requestVideoFrameCallback(onFrame);
        try { await v.play(); } catch (e) {
          /* Autoplay policies or a decode error: fall back to seeking. */
          stopped = true; clearInterval(watchdog); document.removeEventListener('visibilitychange', onHide);
          this._scanBySeek({ from, ...seekArgs() }).then(resolve, reject);
        }
      });
    }

    async _scanBySeek({ from, end, interval, onSample, shouldWait, waitFor, onProgress, signal }) {
      /* Every seek decodes from the previous keyframe (iPhone files: every ~2 s), so each
         sample is expensive here. Battle text stays up for a second or more and is read every
         0.4 s anyway, so sampling that often loses next to nothing and halves the work. */
      interval = Math.max(interval, 0.4);
      for (let t = from; t < end; t += interval) {
        if (signal && signal.aborted) return;
        /* Event-driven when possible: timers crawl in hidden windows. */
        if (waitFor) await waitFor();
        else while (shouldWait()) await new Promise(r => setTimeout(r, 60));
        await this.seek(t);
        onSample(this.still(), t);
        if (onProgress) onProgress(t / end);
      }
    }

    dispose() { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); if (this.ownUrl) URL.revokeObjectURL(this.url); }
  }

  /* Decodes the file directly with WebCodecs (hardware HEVC/H.264) after demuxing it with
     mp4box.js. Unlike <video> playback it does not depend on the window being visible, and it
     runs as fast as the decoder rather than at a fixed playback speed. Same scan() contract as
     VideoSource. iPhone files store frames portrait with a rotation flag and keep their index
     at the end of the file; both are handled. */
  class CodecSource {
    static supported() { return typeof VideoDecoder !== 'undefined' && typeof EncodedVideoChunk !== 'undefined'; }
    constructor(file) {
      this.file = file;
      this.ready = this.open();
    }
    get width() { return this.dispW; }
    get height() { return this.dispH; }
    get video() { return this.canvas; }

    async size() {
      if (this.file.size) return this.file.size;
      const r = await fetch(this.file.url, { headers: { Range: 'bytes=0-0' } });
      return +((r.headers.get('Content-Range') || '').split('/')[1] || 0);
    }
    async read(start, end) {
      if (this.file.url) { const r = await fetch(this.file.url, { headers: { Range: `bytes=${start}-${end - 1}` } }); return r.arrayBuffer(); }
      return this.file.slice(start, end).arrayBuffer();
    }

    async open() {
      const M = this.M = await import('/vendor/mp4box/mp4box.all.mjs');
      this.total = await this.size();
      const mp4 = this.mp4 = M.createFile();
      let info = null, err = null;
      mp4.onReady = i => { info = i; };
      mp4.onError = e => { err = e; };
      let off = 0, n = 0;
      while (!info && !err && off < this.total && n++ < 400) {
        const buf = await this.read(off, Math.min(this.total, off + 4 * 1048576));
        const next = mp4.appendBuffer(M.MP4BoxBuffer.fromArrayBuffer(buf, off));
        off = typeof next === 'number' && next > off ? next : off + buf.byteLength;
      }
      if (!info) throw new Error('Could not read this file\'s structure' + (err ? ': ' + err : ''));
      const vt = info.videoTracks[0];
      if (!vt) throw new Error('No video track in this file.');
      this.track = vt;
      this.timescale = vt.timescale;
      this.duration = vt.duration / vt.timescale || info.duration / info.timescale;
      const trak = mp4.getTrackById(vt.id);
      const entry = trak.mdia.minf.stbl.stsd.entries[0];
      const box = entry.hvcC || entry.avcC || entry.vpcC || entry.av1C;
      let description;
      if (box) {
        const ds = new M.DataStream(undefined, 0, M.Endianness ? M.Endianness.BIG_ENDIAN : false);
        box.write(ds);
        description = new Uint8Array(ds.buffer, 8);   /* drop the box header */
      }
      /* no-preference measured faster than prefer-hardware on this laptop (80 vs 66 fps for
         2.5K HEVC); the browser still picks the hardware decoder when it has one. */
      this.config = { codec: vt.codec, codedWidth: vt.video.width, codedHeight: vt.video.height, description };
      if (!(await VideoDecoder.isConfigSupported(this.config)).supported) throw new Error(`This computer cannot decode ${vt.codec}.`);
      /* Rotation flag from the track matrix (b = sin, a = cos, in 16.16 fixed point). */
      const m = vt.matrix || [65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824];
      const deg = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI);
      this.rotation = ((deg % 360) + 360) % 360;
      const sideways = this.rotation === 90 || this.rotation === 270;
      this.dispW = sideways ? vt.video.height : vt.video.width;
      this.dispH = sideways ? vt.video.width : vt.video.height;
      this.canvas = CME.vision.canvas(this.dispW, this.dispH);
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      if (info.isFragmented) await this.indexFragments(info);
      return this;
    }

    /* Fragmented files (OBS, streaming servers, HLS recorders) keep no frame table in the
       header: frames live in many small moof+mdat pairs. mp4box only learns of a fragment by
       parsing it, so seeking needs our own list of where each fragment starts and its time. */
    async indexFragments(info) {
      const moov = this.mp4.moov, vid = this.track.id, frags = [];
      let p = 0, moovEnd = 0;
      while (p < this.total) {
        const dv = new DataView(await this.read(p, Math.min(this.total, p + 4096)));
        if (dv.byteLength < 8) break;
        const type = i => String.fromCharCode(dv.getUint8(i + 4), dv.getUint8(i + 5), dv.getUint8(i + 6), dv.getUint8(i + 7));
        let len = dv.getUint32(0);
        if (len === 1) len = Number(dv.getBigUint64(8));
        if (len === 0) len = this.total - p;
        const t = type(0);
        if (t === 'moov') moovEnd = p + len;
        if (t === 'moof') {
          /* moof > traf > tfhd (track id) + tfdt (decode time of its first frame). */
          for (let q = 8; q + 8 <= Math.min(len, dv.byteLength);) {
            const l = dv.getUint32(q);
            if (l < 8) break;
            if (type(q) === 'traf') {
              let id = 0, at = null;
              for (let r = q + 8; r + 8 <= Math.min(q + l, dv.byteLength);) {
                const l2 = dv.getUint32(r);
                if (l2 < 8) break;
                if (type(r) === 'tfhd') id = dv.getUint32(r + 12);
                if (type(r) === 'tfdt') at = dv.getUint8(r + 8) ? Number(dv.getBigUint64(r + 12)) : dv.getUint32(r + 12);
                r += l2;
              }
              if (id === vid && at != null) frags.push({ off: p, t: at / this.timescale });
            }
            q += l;
          }
        }
        if (len < 8) break;
        p += len;
      }
      if (!frags.length || !moovEnd) throw new Error('Could not find the frames in this recording.');
      this.frags = frags;
      this.moovBytes = await this.read(0, moovEnd);
      if (!this.duration) this.duration = frags[frags.length - 1].t + 1;
    }

    /* A fresh demuxer that starts at the fragment holding time t: the header, then a stand-in
       mdat header spanning the skipped bytes so every offset stays true. */
    fragmentStart(t) {
      const M = this.M, mp4 = M.createFile(), moovEnd = this.moovBytes.byteLength;
      mp4.appendBuffer(M.MP4BoxBuffer.fromArrayBuffer(this.moovBytes.slice(0), 0));
      /* Fragments need not start on a keyframe: begin a few seconds early and decode forward. */
      let k = 0;
      while (k + 1 < this.frags.length && this.frags[k + 1].t <= t - 3) k++;
      const off = this.frags[k].off;
      if (off > moovEnd) {
        const h = new DataView(new ArrayBuffer(16));
        h.setUint32(0, 1); [...'mdat'].forEach((c, i) => h.setUint8(4 + i, c.charCodeAt(0))); h.setBigUint64(8, BigInt(off - moovEnd));
        mp4.appendBuffer(M.MP4BoxBuffer.fromArrayBuffer(h.buffer, moovEnd));
      }
      return { mp4, off };
    }

    draw(frame) {
      const g = this.ctx, W = this.dispW, H = this.dispH;
      g.save();
      if (this.rotation === 90) { g.translate(W, 0); g.rotate(Math.PI / 2); }
      else if (this.rotation === 180) { g.translate(W, H); g.rotate(Math.PI); }
      else if (this.rotation === 270) { g.translate(0, H); g.rotate(-Math.PI / 2); }
      g.drawImage(frame, 0, 0);
      g.restore();
    }

    /* waitFor(): optional promise-returning backpressure hook (e.g. OCR backlog). */
    scan({ from = 0, to = null, interval = 0.2, onSample, shouldWait = () => false, waitFor = null, onProgress, signal }) {
      const end = to == null ? this.duration : Math.min(to, this.duration);
      return new Promise((resolve, reject) => {
        let next = from, finished = false, failed = null;
        const decoder = this.decoder = new VideoDecoder({
          output: frame => {
            try {
              const t = frame.timestamp / 1e6;
              if (!finished && t >= next && t >= from && t <= end) {
                this.draw(frame);
                onSample(this.canvas, t);
                next = t + interval;
                if (onProgress) onProgress((t - from) / Math.max(0.001, end - from));
              }
            } catch (e) { failed = e; }
            finally { frame.close(); }
          },
          error: e => { failed = e; },
        });
        decoder.configure(this.config);
        const M = this.M, fs = this.frags ? this.fragmentStart(from) : null, mp4 = fs ? fs.mp4 : this.mp4;
        let reachedEnd = false, keyed = false;
        mp4.onSamples = (id, user, samples) => {
          for (const s of samples) {
            const t = s.cts / s.timescale;
            if (t > end + 1) { reachedEnd = true; break; }
            /* The decoder must start on a keyframe. */
            if (!keyed && !s.is_sync) continue;
            keyed = true;
            decoder.decode(new EncodedVideoChunk({ type: s.is_sync ? 'key' : 'delta', timestamp: Math.round(1e6 * s.cts / s.timescale), duration: Math.round(1e6 * s.duration / s.timescale), data: s.data }));
          }
          if (samples.length) mp4.releaseUsedSamples(id, samples[samples.length - 1].number);
        };
        mp4.setExtractionOptions(this.track.id, null, { nbSamples: 60 });
        /* Start at the keyframe before `from`. */
        const sk = fs ? null : mp4.seek(from, true);
        let off = fs ? fs.off : sk && typeof sk.offset === 'number' ? sk.offset : 0;
        mp4.start();
        (async () => {
          try {
            while (!reachedEnd && off < this.total) {
              if (signal && signal.aborted) break;
              if (failed) throw failed;
              /* Wait on events, not timers: hidden windows throttle timers to ~1/s. */
              if (decoder.decodeQueueSize > 24) { await new Promise(r => { decoder.addEventListener('dequeue', r, { once: true }); }); continue; }
              if (waitFor) await waitFor();
              else if (shouldWait()) { await new Promise(r => setTimeout(r, 8)); continue; }
              const buf = await this.read(off, Math.min(this.total, off + 2 * 1048576));
              if (!buf.byteLength) break;
              const nx = mp4.appendBuffer(M.MP4BoxBuffer.fromArrayBuffer(buf, off));
              off = typeof nx === 'number' && nx > off ? nx : off + buf.byteLength;
            }
            mp4.flush();
            await decoder.flush();
            if (failed) throw failed;
            finished = true;
            resolve();
          } catch (e) { finished = true; reject(e); }
        })();
      });
    }

    /* Single frame (calibration, previews): decode forward from the keyframe before t. */
    async seek(t) {
      await this.scan({ from: t, to: t + 0.5, interval: 10, onSample: () => {} });
      return this.canvas;
    }
    dispose() { try { if (this.decoder && this.decoder.state !== 'closed') this.decoder.close(); } catch { } this.mp4 = null; }
  }

  CME.VideoSource = VideoSource;
  CME.CodecSource = CodecSource;
})(window);
