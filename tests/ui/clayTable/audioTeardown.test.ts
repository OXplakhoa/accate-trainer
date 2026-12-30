import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const closedError = () => new DOMException('AudioContext is closed', 'InvalidStateError');

function makeParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

class FakeAudioNode {
  constructor(readonly context: FakeAudioContext) {}
  connect(dest: unknown) {
    return dest;
  }
  disconnect = vi.fn();
}

class FakeGainNode extends FakeAudioNode {
  gain = makeParam();
}

class FakeCompressorNode extends FakeAudioNode {
  threshold = makeParam();
  knee = makeParam();
  ratio = makeParam();
  attack = makeParam();
  release = makeParam();
}

class FakePannerNode extends FakeAudioNode {
  pan = makeParam();
}

class FakeFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass';
  frequency = makeParam();
  Q = makeParam();
}

class FakeConvolverNode extends FakeAudioNode {
  normalize = true;
  buffer: AudioBuffer | null = null;
}

class FakeSourceNode extends FakeAudioNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  loopEnd = 0;
  playbackRate = makeParam();
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
}

class FakeOscillatorNode extends FakeAudioNode {
  frequency = makeParam();
  start = vi.fn();
  stop = vi.fn();
}

function makeAudioBuffer(sampleRate = 48000, length = 48000): AudioBuffer {
  const data = new Float32Array(length);
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: 2,
    getChannelData: () => data,
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
  } as unknown as AudioBuffer;
}

interface PendingResolver {
  resolve: () => void;
  reject: (err: unknown) => void;
}

/** Models W3C Web Audio AudioContext state transitions and pending resume/suspend/decode promises. */
class FakeAudioContext {
  state: AudioContextState = 'suspended';
  currentTime = 1;
  sampleRate = 48000;
  destination = new FakeAudioNode(this);
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  decodeCalls = 0;
  autoResolveResume = false;
  private pending: PendingResolver[] = [];
  sources: FakeSourceNode[] = [];

  createGain() {
    return new FakeGainNode(this);
  }
  createDynamicsCompressor() {
    return new FakeCompressorNode(this);
  }
  createStereoPanner() {
    return new FakePannerNode(this);
  }
  createBiquadFilter() {
    return new FakeFilterNode(this);
  }
  createConvolver() {
    return new FakeConvolverNode(this);
  }
  createBuffer(_ch: number, len: number, sr: number) {
    return makeAudioBuffer(sr, len);
  }
  createBufferSource() {
    const s = new FakeSourceNode(this);
    this.sources.push(s);
    return s;
  }
  createOscillator() {
    return new FakeOscillatorNode(this);
  }

  resume(): Promise<void> {
    this.resumeCalls++;
    if (this.state === 'closed') return Promise.reject(closedError());
    if (this.autoResolveResume) {
      this.state = 'running';
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.pending.push({ resolve, reject });
    });
  }

  suspend(): Promise<void> {
    this.suspendCalls++;
    if (this.state === 'closed') return Promise.reject(closedError());
    return new Promise<void>((resolve, reject) => {
      this.pending.push({ resolve, reject });
    });
  }

  close(): Promise<void> {
    this.closeCalls++;
    if (this.state === 'closed') return Promise.reject(closedError());
    this.state = 'closed';
    const err = closedError();
    const pending = this.pending.splice(0);
    for (const p of pending) p.reject(err);
    return Promise.resolve();
  }

  decodeAudioData(): Promise<AudioBuffer> {
    this.decodeCalls++;
    if (this.state === 'closed') return Promise.reject(closedError());
    return Promise.resolve(makeAudioBuffer(this.sampleRate, this.sampleRate));
  }
}

const flush = async () => {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const nodeProcess = (
  globalThis as unknown as {
    process: {
      on(event: 'unhandledRejection', fn: (reason: unknown) => void): void;
      off(event: 'unhandledRejection', fn: (reason: unknown) => void): void;
    };
  }
).process;

describe('clayTable audio teardown', () => {
  let created: FakeAudioContext[];
  let docListeners: Map<string, Set<() => void>>;
  let doc: {
    hidden: boolean;
    addEventListener: (type: string, fn: () => void) => void;
    removeEventListener: (type: string, fn: () => void) => void;
  };
  let unhandled: unknown[];
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason);
  };

  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.spyOn(performance, 'now').mockReturnValue(10000);
    created = [];
    docListeners = new Map();
    doc = {
      hidden: false,
      addEventListener(type, fn) {
        let set = docListeners.get(type);
        if (!set) {
          set = new Set();
          docListeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener(type, fn) {
        docListeners.get(type)?.delete(fn);
      },
    };
    unhandled = [];
    nodeProcess.on('unhandledRejection', onUnhandled);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });
    vi.stubGlobal(
      'AudioContext',
      class extends FakeAudioContext {
        constructor() {
          super();
          created.push(this);
        }
      },
    );
  });

  afterEach(() => {
    nodeProcess.off('unhandledRejection', onUnhandled);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not leak an unhandled InvalidStateError when closeAudio() cancels a pending resume()', async () => {
    const { audio, closeAudio } = await import('../../../src/ui/clayTable/audio');

    audio();
    expect(created).toHaveLength(1);
    expect(created[0]!.resumeCalls).toBe(1);

    closeAudio();
    await flush();

    expect(unhandled).toEqual([]);
  });

  it('does not leak an unhandled InvalidStateError when closeAudio() cancels a pending visibility suspend()', async () => {
    const { audio, closeAudio } = await import('../../../src/ui/clayTable/audio');

    audio();
    doc.hidden = true;
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    expect(created[0]!.suspendCalls).toBe(1);

    closeAudio();
    await flush();

    expect(unhandled).toEqual([]);
  });

  it('does not leak an unhandled InvalidStateError when sound.ts fetchSound finishes or decodeAudioData rejects after closeAudio() in ban mode', async () => {
    const reqs: ReturnType<typeof deferred<Response>>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        const d = deferred<Response>();
        reqs.push(d);
        return d.promise;
      }),
    );

    const { closeAudio } = await import('../../../src/ui/clayTable/audio');
    const { setSound, stopSound } = await import('../../../src/ui/clayTable/sound');

    // Case A: fetch resolves after closeAudio() (before decodeAudioData starts)
    setSound('ban');
    expect(reqs).toHaveLength(2);
    created[0]!.state = 'running';
    created[0]!.autoResolveResume = true;

    stopSound();
    closeAudio();

    for (const r of reqs) {
      r.resolve({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      } as unknown as Response);
    }
    await flush();
    expect(created[0]!.decodeCalls).toBe(0);
    expect(unhandled).toEqual([]);

    // Case B: decodeAudioData is already in flight when closeAudio() rejects it with InvalidStateError
    const decodeDef = deferred<AudioBuffer>();
    reqs.length = 0;
    setSound('ban');
    const ctx2 = created[1]!;
    ctx2.state = 'running';
    ctx2.autoResolveResume = true;
    ctx2.decodeAudioData = () => {
      ctx2.decodeCalls++;
      return decodeDef.promise;
    };
    for (const r of reqs) {
      r.resolve({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      } as unknown as Response);
    }
    await flush();
    expect(ctx2.decodeCalls).toBe(2);

    stopSound();
    closeAudio();
    decodeDef.reject(closedError());
    await flush();
    expect(unhandled).toEqual([]);
  });

  it('hush() in voice.ts does not resume during teardown and does not open a new AudioContext after closeAudio()', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
        } as unknown as Response),
      ),
    );

    const { audio, closeAudio } = await import('../../../src/ui/clayTable/audio');
    const { say, setVoices, stopVoices } = await import('../../../src/ui/clayTable/voice');

    // Start voices and let the context reach running state so say() actually plays a clip.
    setVoices(true);
    expect(created).toHaveLength(1);
    created[0]!.state = 'running';
    created[0]!.autoResolveResume = true;
    await flush();

    say('nong', 'win', 0, 0);
    await flush();
    expect(created[0]!.sources).toHaveLength(1);

    // Part A: normal teardown order (stopVoices then closeAudio) while a clip is playing.
    // Make resume() stay pending like a real async AudioContext.resume().
    created[0]!.autoResolveResume = false;
    const resumesBefore = created[0]!.resumeCalls;
    stopVoices();
    expect(created[0]!.resumeCalls).toBe(resumesBefore);
    expect(created[0]!.sources[0]!.stop).toHaveBeenCalledTimes(1);
    closeAudio();
    await flush();
    expect(unhandled).toEqual([]);
    expect(created).toHaveLength(1);

    // Part B: hush() called after closeAudio() (e.g. setVoices(false)) must not reopen a new context.
    audio();
    expect(created).toHaveLength(2);
    created[1]!.state = 'running';
    created[1]!.autoResolveResume = true;
    setVoices(true);
    await flush();

    vi.spyOn(performance, 'now').mockReturnValue(20000);
    say('nong', 'win', 0, 0);
    await flush();
    expect(created[1]!.sources).toHaveLength(1);

    closeAudio();
    setVoices(false);
    await flush();

    expect(created).toHaveLength(2);
    expect(unhandled).toEqual([]);
  });

  it('voice.ts retries loading on a fresh AudioContext after stopVoices() + closeAudio() interrupts an in-flight load', async () => {
    const reqs: ReturnType<typeof deferred<Response>>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        const d = deferred<Response>();
        reqs.push(d);
        return d.promise;
      }),
    );

    const { closeAudio } = await import('../../../src/ui/clayTable/audio');
    const { say, setVoices, stopVoices } = await import('../../../src/ui/clayTable/voice');

    // First mount: start voice fetch, then leave before it resolves.
    setVoices(true);
    expect(reqs).toHaveLength(1);
    stopVoices();
    closeAudio();

    // Second mount: starts a fresh load on a new running context before the old request settles.
    setVoices(true);
    expect(reqs).toHaveLength(2);
    created[1]!.state = 'running';
    created[1]!.autoResolveResume = true;

    // Old request resolves onto the closed first context; new request resolves onto the live second context.
    reqs[0]!.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    } as unknown as Response);
    reqs[1]!.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    } as unknown as Response);
    await flush();

    say('nong', 'win', 0, 0);
    await flush();
    expect(created[1]!.sources).toHaveLength(1);
    expect(unhandled).toEqual([]);

    stopVoices();
    closeAudio();
    await flush();
    expect(unhandled).toEqual([]);
  });

  it('stopSound() in phong mode stops room air immediately without leaving a 1600ms teardown timer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
        } as unknown as Response),
      ),
    );

    const { closeAudio } = await import('../../../src/ui/clayTable/audio');
    const { setSound, stopSound } = await import('../../../src/ui/clayTable/sound');

    setSound('phong');
    created[0]!.state = 'running';
    created[0]!.autoResolveResume = true;
    await flush();

    // Room air created buffer sources for the lounge room.
    expect(created[0]!.sources.length).toBeGreaterThan(0);

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    stopSound();
    // stopSound() should stop air immediately instead of scheduling a 1600ms fade timer.
    expect(setTimeoutSpy).not.toHaveBeenCalled();
    for (const s of created[0]!.sources) expect(s.stop).toHaveBeenCalled();

    closeAudio();
    setTimeoutSpy.mockRestore();
    await flush();
    expect(unhandled).toEqual([]);
  });

  it('keeps real sound file load failures observable instead of hiding them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        } as unknown as Response),
      ),
    );

    const { audio, closeAudio, fetchSound } = await import('../../../src/ui/clayTable/audio');
    const { setSound, stopSound } = await import('../../../src/ui/clayTable/sound');

    const { c } = audio();
    created[0]!.state = 'running';
    created[0]!.autoResolveResume = true;

    await expect(fetchSound(c, '/missing.flac')).rejects.toThrow('Không tải được âm thanh (404)');

    // Corrupt audio data (EncodingError) also stays a rejection on an open context.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
        } as unknown as Response),
      ),
    );
    const origDecode = created[0]!.decodeAudioData.bind(created[0]!);
    created[0]!.decodeAudioData = () =>
      Promise.reject(new DOMException('Unable to decode audio data', 'EncodingError'));
    await expect(fetchSound(c, '/corrupt.flac')).rejects.toThrow('Unable to decode audio data');
    created[0]!.decodeAudioData = origDecode;

    // In ban mode while the context stays open, a real 404 still rejects as before.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        } as unknown as Response),
      ),
    );
    setSound('ban');
    await flush();
    expect(unhandled).toHaveLength(1);
    expect((unhandled[0] as Error).message).toContain('Không tải được âm thanh (404)');
    unhandled.length = 0;

    // In phong mode, a real 404 still degrades silently as before.
    stopSound();
    setSound('phong');
    await flush();
    expect(unhandled).toEqual([]);

    // Clean up without triggering a closed-context rejection.
    stopSound();
    closeAudio();
    await flush();
    expect(unhandled).toEqual([]);
  });
});
