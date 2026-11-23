import { createRng, type Rng } from '../../engine';
import type { AudioSettings } from '../sandbox/types';
import { generateImpulseResponse, generateNoise, softClipCurve } from './buffers';
import { LoungePad } from './LoungePad';

const CHANNELS = ['music', 'chips', 'cards', 'timer', 'ui'] as const;
export type AudioChannel = (typeof CHANNELS)[number];

export const MAX_AUDIO_VOICES = 64;
const MAX_PENDING_CUES = 8;
const VOLUME_SCALE = 0.22;
const SILENCE = 0.0001;

/** One resonance of a noise-excited resonator: a high-Q band-pass with its own decay. */
export interface ModalMode {
  readonly frequency: number;
  readonly q: number;
  /** Rough output level relative to the layer volume (band-width compensated). */
  readonly gain: number;
  /** Seconds for this resonance to die away. */
  readonly decay: number;
}

export interface SoundLayer {
  readonly wave: 'noise' | 'sine' | 'triangle';
  /** Noise layers only: modal synthesis, one voice for all resonances. */
  readonly modes?: readonly ModalMode[];
  readonly frequency: number;
  readonly endFrequency?: number;
  readonly filter?: BiquadFilterType;
  readonly filterFrequency?: number;
  readonly q?: number;
  readonly duration: number;
  readonly attack: number;
  readonly volume: number;
  readonly delay?: number;
  readonly release?: number;
  readonly pan?: number;
}

const REVERB_SEND: Record<AudioChannel, number> = {
  music: 0.3,
  chips: 0.2,
  cards: 0.17,
  timer: 0,
  ui: 0.12,
};
const REVERB_RETURN = 0.55;

interface Voice {
  readonly end: number;
  readonly channel: AudioChannel;
  readonly source: AudioScheduledSourceNode;
  readonly nodes: readonly AudioNode[];
}

interface Cue {
  readonly channel: AudioChannel;
  readonly layers: readonly SoundLayer[];
  readonly pan: number;
}

export const DRILL_AUDIO_SETTINGS: AudioSettings = Object.freeze({
  muted: false,
  music: 0,
  chips: 65,
  cards: 55,
  timer: 42,
});

/** Owns the Web Audio graph and the lifetime of every scheduled source. */
export class AudioCore {
  private context: BaseAudioContext | null = null;
  private offline = false;
  private masterLevel = 1;
  private fixedStart: number | null = null;
  private master: GainNode | null = null;
  private readonly buses = new Map<AudioChannel, GainNode>();
  private readonly graph: AudioNode[] = [];
  private readonly voices = new Set<Voice>();
  private noiseBuffer: AudioBuffer | null = null;
  private readonly irRng: Rng;
  private pending: Cue[] = [];
  private resumePending: { fromGesture: boolean } | null = null;
  private suspending = false;
  private observedDocument: Document | null = null;
  private readonly noiseRng: Rng;
  private readonly pad = new LoungePad((layers, at) => {
    this.schedule({ channel: 'music', layers, pan: 0 }, at);
  });

  constructor(
    private settings: AudioSettings,
    rng: Rng = createRng('accate-audio'),
  ) {
    this.noiseRng = rng.fork('noise');
    this.irRng = rng.fork('impulse');
  }

  /**
   * Drive this graph from an existing (usually offline) context, for rendering demos.
   * The context is treated as running; sound start times come from `startSoundsAt`.
   */
  attach(context: BaseAudioContext, masterLevel = 1): void {
    this.dispose();
    this.masterLevel = masterLevel;
    this.context = context;
    this.offline = true;
    this.buildGraph(context);
    this.syncSettings();
  }

  /** Offline rendering: schedule every following sound at this absolute time. `null` resets. */
  startSoundsAt(time: number | null): void {
    this.fixedStart = time;
  }

  isUnlocked(): boolean {
    return this.context !== null;
  }

  unlockFromUserGesture(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (!this.context) {
        const AudioContextClass =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (typeof AudioContextClass !== 'function') return false;
        this.context = new AudioContextClass();
        this.buildGraph(this.context);
        this.context.onstatechange = this.syncMusic;
        if (typeof document !== 'undefined') {
          this.observedDocument = document;
          document.addEventListener('visibilitychange', this.syncVisibility);
        }
      }
      if (this.observedDocument?.hidden) this.syncVisibility();
      else {
        void this.resumeContext(this.context, true);
        this.syncSettings();
      }
      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  updateSettings(settings: AudioSettings): void {
    this.settings = settings;
    this.syncSettings();
  }

  play(channel: AudioChannel, layers: readonly SoundLayer[], pan = 0): void {
    const context = this.context;
    if (!context || this.suspending || !this.canPlay(channel) || layers.length === 0) return;
    const cue = { channel, layers, pan };
    if (this.offline || context.state === 'running') {
      this.schedule(cue, this.fixedStart ?? context.currentTime + 0.008);
    } else if (this.resumePending?.fromGesture && this.pending.length < MAX_PENDING_CUES) {
      this.pending.push(cue);
    }
  }

  dispose(): void {
    this.pad.stop();
    this.pending = [];
    this.resumePending = null;
    this.suspending = false;
    for (const voice of this.voices) this.release(voice, true);
    this.observedDocument?.removeEventListener('visibilitychange', this.syncVisibility);
    this.observedDocument = null;
    for (const node of this.graph) node.disconnect();
    this.graph.length = 0;
    this.buses.clear();
    this.master = null;
    this.noiseBuffer = null;
    this.fixedStart = null;

    const context = this.context;
    this.context = null;
    if (context && !this.offline) {
      const live = context as AudioContext;
      live.onstatechange = null;
      if (live.state !== 'closed') void live.close().catch(() => {});
    }
    this.offline = false;
    this.masterLevel = 1;
  }

  private buildGraph(context: BaseAudioContext): void {
    const master = context.createGain();
    this.graph.push(master);
    this.master = master;
    // Gentle glue compressor, then a fast limiter, then a soft clip as the last guard.
    const glue = context.createDynamicsCompressor();
    this.graph.push(glue);
    glue.threshold.value = -20;
    glue.knee.value = 16;
    glue.ratio.value = 3;
    glue.attack.value = 0.006;
    glue.release.value = 0.2;
    const limiter = context.createDynamicsCompressor();
    this.graph.push(limiter);
    limiter.threshold.value = -6;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.09;
    glue.connect(limiter);
    limiter.connect(master);
    if (typeof context.createWaveShaper === 'function') {
      const shaper = context.createWaveShaper();
      this.graph.push(shaper);
      shaper.curve = softClipCurve();
      shaper.oversample = '2x';
      master.connect(shaper);
      shaper.connect(context.destination);
    } else {
      master.connect(context.destination);
    }

    for (const channel of CHANNELS) {
      const bus = context.createGain();
      this.graph.push(bus);
      this.buses.set(channel, bus);
      bus.connect(glue);
    }

    let reverbIn: GainNode | null = null;
    if (typeof context.createConvolver === 'function') {
      reverbIn = context.createGain();
      const convolver = context.createConvolver();
      const reverbOut = context.createGain();
      this.graph.push(reverbIn, convolver, reverbOut);
      const [left, right] = generateImpulseResponse(this.irRng, context.sampleRate);
      const impulse = context.createBuffer(2, left.length, context.sampleRate);
      impulse.getChannelData(0).set(left);
      impulse.getChannelData(1).set(right);
      convolver.buffer = impulse;
      reverbOut.gain.value = REVERB_RETURN;
      reverbIn.connect(convolver);
      convolver.connect(reverbOut);
      reverbOut.connect(glue);
    }
    if (reverbIn) {
      for (const channel of CHANNELS) {
        if (REVERB_SEND[channel] <= 0) continue;
        const send = context.createGain();
        this.graph.push(send);
        send.gain.value = REVERB_SEND[channel];
        this.buses.get(channel)!.connect(send);
        send.connect(reverbIn);
      }
    }
  }

  private volume(channel: AudioChannel): number {
    // The existing chip slider also controls table UI cues such as the out-of-turn alert.
    const level = this.settings[channel === 'ui' ? 'chips' : channel];
    const clamped = Number.isFinite(level) ? Math.max(0, Math.min(level, 100)) : 0;
    return (clamped / 100) * VOLUME_SCALE;
  }

  private isAudible(): boolean {
    return !this.settings.muted && !this.observedDocument?.hidden;
  }

  private canPlay(channel: AudioChannel): boolean {
    return this.isAudible() && this.volume(channel) > 0;
  }

  private readonly syncSettings = (): void => {
    if (!this.master) return;
    this.master.gain.value = this.isAudible() ? this.masterLevel : 0;
    for (const [channel, bus] of this.buses) bus.gain.value = this.volume(channel);
    this.pending = this.pending.filter(({ channel }) => this.canPlay(channel));
    for (const voice of this.voices) {
      if (!this.canPlay(voice.channel)) this.release(voice, true);
    }
    this.syncMusic();
  };

  private readonly syncMusic = (): void => {
    const context = this.context;
    if (
      context?.state === 'running' &&
      !this.offline &&
      !this.suspending &&
      this.canPlay('music')
    ) {
      this.pad.start(context as AudioContext);
    } else {
      this.pad.stop();
      for (const voice of this.voices) {
        if (voice.channel === 'music') this.release(voice, true);
      }
    }
  };

  private readonly syncVisibility = (): void => {
    const context = this.context;
    if (!context || context.state === 'closed') return;
    this.syncSettings();
    if (this.observedDocument?.hidden) {
      // A gesture resume may be waiting for browser permission. Suspend without waiting for it.
      this.resumePending = null;
      void this.suspendContext(context);
    } else {
      void this.resumeContext(context, false);
    }
  };

  private async suspendContext(context: BaseAudioContext): Promise<void> {
    if (this.suspending) return;
    this.suspending = true;
    try {
      await (context as AudioContext).suspend();
    } catch {
      // Visibility still gates playback if the browser could not suspend the context.
    }
    if (this.context !== context) return;
    this.suspending = false;
    if (!this.observedDocument?.hidden) void this.resumeContext(context, false);
    this.syncMusic();
  }

  private async resumeContext(context: BaseAudioContext, fromGesture: boolean): Promise<void> {
    if (this.suspending || context.state === 'running' || context.state === 'closed') return;
    if (this.resumePending && (!fromGesture || this.resumePending.fromGesture)) return;

    const attempt = { fromGesture };
    this.resumePending = attempt;
    let resumed = false;
    try {
      await (context as AudioContext).resume();
      resumed = true;
    } catch {
      // A later gesture may retry if the browser blocks the visibility resume.
    }
    if (this.resumePending !== attempt) return;
    this.resumePending = null;
    const pending = this.pending;
    this.pending = [];
    if (resumed) {
      this.syncSettings();
      for (const cue of pending) this.play(cue.channel, cue.layers, cue.pan);
    }
  }

  private schedule(cue: Cue, at: number): void {
    const context = this.context;
    const bus = this.buses.get(cue.channel);
    if (!context || (!this.offline && context.state !== 'running')) return;
    if (!bus || !this.canPlay(cue.channel)) return;
    // Keep a few slots for the clock and brief UI cues when chip piles overlap.
    const limit = cue.channel === 'chips' ? MAX_AUDIO_VOICES - 8 : MAX_AUDIO_VOICES;
    for (const layer of cue.layers) {
      if (this.voiceCount(at + (layer.delay ?? 0)) >= limit) break;
      this.startLayer(context, bus, cue, layer, at + (layer.delay ?? 0));
    }
  }

  /** Offline renders schedule everything up front, so count only voices still sounding at that time. */
  private voiceCount(at: number): number {
    if (!this.offline) return this.voices.size;
    let count = 0;
    for (const voice of this.voices) if (voice.end > at) count++;
    return count;
  }

  private startLayer(
    context: BaseAudioContext,
    bus: GainNode,
    cue: Cue,
    layer: SoundLayer,
    at: number,
  ): void {
    const nodes: AudioNode[] = [];
    let voice: Voice | undefined;
    try {
      const end = at + layer.duration;
      const source = this.createSource(context, layer, nodes, at, end);
      let output: AudioNode = source;
      const modal = layer.wave === 'noise' && layer.modes !== undefined && layer.modes.length > 0;
      if (!modal && layer.filter) {
        const filter = context.createBiquadFilter();
        nodes.push(filter);
        filter.type = layer.filter;
        filter.frequency.setValueAtTime(layer.filterFrequency ?? layer.frequency, at);
        if (layer.endFrequency !== undefined) {
          filter.frequency.exponentialRampToValueAtTime(layer.endFrequency, end);
        }
        filter.Q.value = layer.q ?? 0.7;
        output.connect(filter);
        output = filter;
      }
      const envelope = context.createGain();
      nodes.push(envelope);
      envelope.gain.setValueAtTime(SILENCE, at);
      envelope.gain.linearRampToValueAtTime(layer.volume, at + layer.attack);
      if (layer.release !== undefined) {
        envelope.gain.setValueAtTime(layer.volume, end - layer.release);
      }
      envelope.gain.exponentialRampToValueAtTime(SILENCE, end);
      if (modal) {
        for (const mode of layer.modes!) {
          const resonator = context.createBiquadFilter();
          const level = context.createGain();
          nodes.push(resonator, level);
          resonator.type = 'bandpass';
          resonator.frequency.setValueAtTime(mode.frequency, at);
          resonator.Q.value = mode.q;
          // A narrow band passes little noise: lift it back to a usable level.
          const lift = Math.sqrt(11025 / Math.max(1, mode.frequency / mode.q));
          level.gain.setValueAtTime(mode.gain * lift, at);
          level.gain.exponentialRampToValueAtTime(SILENCE, at + mode.decay);
          source.connect(resonator);
          resonator.connect(level);
          level.connect(envelope);
        }
      } else {
        output.connect(envelope);
      }
      output = envelope;

      const panner = this.createPanner(context, layer.pan ?? cue.pan);
      if (panner) {
        nodes.push(panner);
        output.connect(panner);
        output = panner;
      }
      output.connect(bus);

      const playing: Voice = { end, channel: cue.channel, source, nodes };
      voice = playing;
      this.voices.add(playing);
      source.onended = () => this.release(playing, false);
      if (layer.wave === 'noise') {
        (source as AudioBufferSourceNode).start(at, this.noiseRng.next() * 0.6);
      } else {
        source.start(at);
      }
      source.stop(end + 0.004);
    } catch {
      if (voice) this.release(voice, true);
      else for (const node of nodes) node.disconnect();
    }
  }

  private createSource(
    context: BaseAudioContext,
    layer: SoundLayer,
    nodes: AudioNode[],
    at: number,
    end: number,
  ): AudioScheduledSourceNode {
    if (layer.wave === 'noise') {
      const source = context.createBufferSource();
      nodes.push(source);
      source.buffer = this.noiseBuffer ??= this.buildNoise(context);
      source.loop = true;
      return source;
    }
    const oscillator = context.createOscillator();
    nodes.push(oscillator);
    oscillator.type = layer.wave;
    oscillator.frequency.setValueAtTime(layer.frequency, at);
    if (!layer.filter && layer.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(layer.endFrequency, end);
    }
    return oscillator;
  }

  private buildNoise(context: BaseAudioContext): AudioBuffer {
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    buffer.getChannelData(0).set(generateNoise(this.noiseRng, context.sampleRate));
    return buffer;
  }

  private createPanner(context: BaseAudioContext, pan: number): StereoPannerNode | null {
    if (typeof context.createStereoPanner !== 'function') return null;
    try {
      const panner = context.createStereoPanner();
      panner.pan.value = Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) : 0;
      return panner;
    } catch {
      return null;
    }
  }

  private release(voice: Voice, stop: boolean): void {
    if (!this.voices.delete(voice)) return;
    voice.source.onended = null;
    if (stop) {
      try {
        voice.source.stop();
      } catch {
        // The browser may already have stopped this source.
      }
    }
    for (const node of voice.nodes) node.disconnect();
  }
}
