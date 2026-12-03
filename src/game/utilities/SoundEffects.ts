import * as Phaser from "phaser";

/**
 * Safely retrieves an active Web Audio API AudioContext from a Phaser Scene.
 * Returns null if the browser or test environment is running with audio disabled.
 */
function getAudioContext(scene: Phaser.Scene): AudioContext | null {
    const soundManager = scene.sound as Phaser.Sound.WebAudioSoundManager;
    if (!soundManager || !("context" in soundManager) || !soundManager.context) {
        return null;
    }

    const ctx = soundManager.context;
    if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
    }
    return ctx;
}

// Cooldown tracker so holding an arrow key against a wall doesn't spam the bump sound every frame
let lastWallBumpTime = 0;

/**
 * Deep, heavy shotgun blast ("K-BOOM!"):
 * Built from an explosive full-bodied noise blast (with a sweeping low-pass boom tail)
 * layered over a deep low-end cannon punch—no high-to-low pitched oscillator squeaks.
 */
export function playPewPew(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const blastDuration = 0.38;

    // 1. Heavy, roaring shotgun noise blast (full-spectrum impact decaying into a deep room boom)
    const bufferSize = Math.floor(ctx.sampleRate * blastDuration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    let heldGrain = 0;
    for (let i = 0; i < bufferSize; i++) {
        const t = i / bufferSize;
        // Blend full white noise with coarse 4-sample grains for a thick, crunchy 16-bit shotgun roar
        if (i % 4 === 0) {
            heldGrain = Math.random() * 2 - 1;
        }
        const white = Math.random() * 2 - 1;
        const raw = 0.6 * heldGrain + 0.4 * white;

        // Hard-saturated initial blast wave followed by a heavy exponential tail
        const env = t < 0.06 ? 1.0 : Math.pow(1 - (t - 0.06) / 0.94, 1.9);
        output[i] = Math.tanh(raw * 2.2) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    // Low-pass starts wide open (3400Hz) for the initial shotgun crack, then drops into a deep 240Hz rumble
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(3400, now);
    lowpass.frequency.exponentialRampToValueAtTime(750, now + 0.09);
    lowpass.frequency.exponentialRampToValueAtTime(240, now + blastDuration);

    // Low-mid bass boost at 140Hz gives the shotgun blast heavy chest weight
    const bassBoost = ctx.createBiquadFilter();
    bassBoost.type = "peaking";
    bassBoost.frequency.setValueAtTime(140, now);
    bassBoost.Q.setValueAtTime(1.0, now);
    bassBoost.gain.setValueAtTime(8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.85, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + blastDuration);

    noise.connect(bassBoost);
    bassBoost.connect(lowpass);
    lowpass.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + blastDuration);

    // 2. Deep low-frequency cannon thump (starts at 150Hz -> 36Hz so there is zero high-pitched squeak)
    const punchDur = 0.18;
    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();

    punchOsc.type = "triangle";
    punchOsc.frequency.setValueAtTime(150, now);
    punchOsc.frequency.exponentialRampToValueAtTime(36, now + punchDur);

    punchGain.gain.setValueAtTime(0.9, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + punchDur);

    punchOsc.connect(punchGain);
    punchGain.connect(ctx.destination);

    punchOsc.start(now);
    punchOsc.stop(now + punchDur);
}

/**
 * Low, punchy "thud" sound when bumping into a wall or obstacle.
 * Uses a 500ms cooldown (matching classic Pokémon wall-bump cadence) and a louder square/triangle blend
 * so it cuts through clearly on all speakers without playing too frequently.
 */
export function playWallBump(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - lastWallBumpTime < 500) return;
    lastWallBumpTime = nowMs;

    const now = ctx.currentTime;
    const duration = 0.11;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Square wave through a low-pass filter gives the classic Game Boy "thud" warmth and volume
    osc.type = "square";
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(50, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(380, now);

    gain.gain.setValueAtTime(0.65, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
}

/**
 * Punchy melee hit / damage impact sound (low-end thud layered with a short noise crunch).
 */
export function playHitSound(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.14;

    // 1. Low-frequency impact punch
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + duration);

    oscGain.gain.setValueAtTime(0.3, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);

    // 2. Short filtered white-noise burst for the "smack" texture
    const bufferSize = Math.floor(ctx.sampleRate * 0.07);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
    }

    const whiteNoise = ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.25, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    whiteNoise.start(now);
    whiteNoise.stop(now + 0.07);
}

/**
 * Quiet, airy whoosh sound for melee attack wind-ups before the impact hit.
 */
export function playWhooshSound(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.22;

    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
        const t = i / bufferSize;
        // Smooth bell-shaped envelope for a soft breathy whoosh
        const env = Math.sin(t * Math.PI);
        output[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.Q.setValueAtTime(1.6, now);
    bandpass.frequency.setValueAtTime(340, now);
    bandpass.frequency.exponentialRampToValueAtTime(1150, now + duration * 0.55);
    bandpass.frequency.exponentialRampToValueAtTime(520, now + duration);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(2200, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + duration * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration);
}

/**
 * Smooth, uniform electronic Yu-Gi-Oh! Life Points counter sound:
 * Every tick plays at the exact same constant high-guitar-string pitch (1385Hz)
 * with a soft fade-in/fade-out envelope so it sounds completely steady and non-erratic.
 */
export function playHealSound(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const tickCount = 15;
    const tickInterval = 0.095; // 95ms spacing between ticks
    const tickDuration = 0.062;
    const constantFreq = 1385; // Every tick has the exact same pitch (F6)

    for (let i = 0; i < tickCount; i++) {
        const start = now + i * tickInterval;

        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(constantFreq, start);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2400, start);
        filter.Q.setValueAtTime(1.2, start);

        // Smooth, non-percussive envelope: gentle 14ms fade-in and soft 22ms fade-out
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.2, start + 0.014);
        gain.gain.setValueAtTime(0.2, start + tickDuration - 0.022);
        gain.gain.linearRampToValueAtTime(0.0001, start + tickDuration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + tickDuration);
    }
}

/**
 * Upbeat "Order Up!" chime when completing a pizza order successfully.
 */
export function playPizzaSuccess(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    // Cheerful triad fanfare: G5 -> B5 -> D6
    const notes = [
        { freq: 783.99, delay: 0, duration: 0.09 },
        { freq: 987.77, delay: 0.08, duration: 0.09 },
        { freq: 1174.66, delay: 0.16, duration: 0.25 }
    ];

    notes.forEach(({ freq, delay, duration }) => {
        const start = now + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.28, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + duration);
    });
}

/**
 * Descending "womp-womp" buzzer when a pizza order fails or times out.
 */
export function playPizzaFailure(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    // Two descending low sawtooth tones
    const tones = [
        { startFreq: 260, endFreq: 210, delay: 0, duration: 0.16 },
        { startFreq: 200, endFreq: 130, delay: 0.17, duration: 0.3 }
    ];

    tones.forEach(({ startFreq, endFreq, delay, duration }) => {
        const start = now + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(startFreq, start);
        osc.frequency.linearRampToValueAtTime(endFreq, start + duration);

        gain.gain.setValueAtTime(0.2, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + duration);
    });
}

/**
 * Heavy, crunchy 2-part "CH-CHK!" door sound:
 * Balanced between crisp mechanical crunch and warm low-mid door weight,
 * with a controlled volume and rounded top end so it doesn't sound like a sharp slap.
 */
export function playDoorSound(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;

    const playStroke = (
        startTime: number,
        duration: number,
        peakFreqStart: number,
        peakFreqEnd: number,
        bodyStartFreq: number,
        bodyEndFreq: number,
        volume: number
    ) => {
        // 1. Mid-range latch transient (lowered from 3200Hz to 1350Hz so it thuds instead of slapping)
        const snapDur = 0.038;
        const snapOsc = ctx.createOscillator();
        const snapGain = ctx.createGain();

        snapOsc.type = "triangle";
        snapOsc.frequency.setValueAtTime(1350, startTime);
        snapOsc.frequency.exponentialRampToValueAtTime(210, startTime + snapDur);

        snapGain.gain.setValueAtTime(volume * 0.4, startTime);
        snapGain.gain.exponentialRampToValueAtTime(0.001, startTime + snapDur);

        snapOsc.connect(snapGain);
        snapGain.connect(ctx.destination);

        snapOsc.start(startTime);
        snapOsc.stop(startTime + snapDur);

        // 2. Heavy grainy "CH" crunch with a warm 2400Hz low-pass ceiling to take off the harsh slap
        const bufferSize = Math.floor(ctx.sampleRate * duration);
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);

        const holdSamples = 6; // Medium step keeps the gravelly crunch while softening piercing highs
        let currentSample = 0;
        for (let i = 0; i < bufferSize; i++) {
            if (i % holdSamples === 0) {
                const raw = Math.random() * 2 - 1;
                currentSample = Math.sign(raw) * Math.pow(Math.abs(raw), 0.65);
            }
            const t = i / bufferSize;
            // Very brief 3% attack edge prevents a sharp pop/slap while staying immediate
            const attack = t < 0.03 ? t / 0.03 : 1;
            const grain = 0.78 + 0.22 * Math.sin(i * 0.16);
            const env = attack * Math.pow(1 - t, 1.25);
            output[i] = currentSample * env * grain;
        }

        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        // Keep low-mids down to 180Hz for heavier door weight
        const highpass = ctx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.setValueAtTime(180, startTime);

        // Roll off harsh frequencies above 2400Hz so it sounds like a heavy door mechanism
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.setValueAtTime(2400, startTime);

        // Moderate peaking sweep for the "CH-CHK" vocal movement
        const crunchBoost = ctx.createBiquadFilter();
        crunchBoost.type = "peaking";
        crunchBoost.Q.setValueAtTime(1.4, startTime);
        crunchBoost.gain.setValueAtTime(4.5, startTime);
        crunchBoost.frequency.setValueAtTime(peakFreqStart, startTime);
        crunchBoost.frequency.exponentialRampToValueAtTime(peakFreqEnd, startTime + duration);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(volume, startTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.008, startTime + duration);

        noise.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(crunchBoost);
        crunchBoost.connect(noiseGain);
        noiseGain.connect(ctx.destination);

        noise.start(startTime);
        noise.stop(startTime + duration);

        // 3. Deeper, heavier door body underneath
        const osc = ctx.createOscillator();
        const oscFilter = ctx.createBiquadFilter();
        const oscGain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(bodyStartFreq, startTime);
        osc.frequency.exponentialRampToValueAtTime(bodyEndFreq, startTime + duration);

        oscFilter.type = "lowpass";
        oscFilter.frequency.setValueAtTime(1350, startTime);

        oscGain.gain.setValueAtTime(volume * 0.7, startTime);
        oscGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        osc.connect(oscFilter);
        oscFilter.connect(oscGain);
        oscGain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + duration);
    };

    // Stroke 1 ("CH-" at 0ms, 180ms long): Heavier, quieter mechanical unlatch
    playStroke(now, 0.18, 1100, 2100, 145, 215, 0.42);

    // Stroke 2 ("-CHK!" at 340ms, 220ms long): Distinct pause before the deep downward door lock
    playStroke(now + 0.34, 0.22, 1950, 780, 185, 55, 0.52);
}

const PIZZA_BGM_KEY = "pizza_bgm";

export function playPizzaBgm(scene: Phaser.Scene): void {
    const start = () => {
        if (!scene.scene.isActive()) return;
        const context = (scene.sound as Phaser.Sound.WebAudioSoundManager).context;
        if (context?.state === "suspended") {
            context.resume().catch(() => {});
        }
        if (!scene.cache.audio.exists(PIZZA_BGM_KEY)) return;
        const existing = scene.sound.get(PIZZA_BGM_KEY);
        if (existing?.isPlaying) return;
        const config = { loop: true, volume: 0.35 };
        if (existing) {
            existing.play(config);
            return;
        }
        scene.sound.play(PIZZA_BGM_KEY, config);
    };

    if (scene.sound.locked) {
        scene.sound.once("unlocked", start);
        return;
    }

    // Scene.create runs while the scene is still "creating", so isActive() is false
    // until that method returns. Wait for the create event before starting playback.
    if (!scene.scene.isActive()) {
        scene.events.once("create", start);
        return;
    }

    start();
}

export function stopPizzaBgm(scene: Phaser.Scene): void {
    scene.sound.get(PIZZA_BGM_KEY)?.stop();
}

/**
 * Classic cartoon banana-peel slipping whistle ("wheee-OOOP!"):
 * Rapid upward slide whistle with vibrato wobble followed by a quick comic swoop.
 */
export function playBananaSlip(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.46;

    // Main slide-whistle oscillator
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sine";

    // Rapid upward slip -> quick dip -> high comic flick-up
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(1250, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(1650, now + duration);

    // Subtle triangle overtone for classic cartoon whistle brightness
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(680, now);
    overtone.frequency.exponentialRampToValueAtTime(2500, now + 0.16);
    overtone.frequency.exponentialRampToValueAtTime(960, now + 0.28);
    overtone.frequency.exponentialRampToValueAtTime(3300, now + duration);

    // Fast LFO vibrato for the wobbly "scrambling feet" feel
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(55, now);
    lfoGain.gain.linearRampToValueAtTime(20, now + duration);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(overtone.frequency);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.32, now + 0.025);
    oscGain.gain.setValueAtTime(0.28, now + duration - 0.08);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.09, now + 0.025);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    overtone.connect(overtoneGain);
    overtoneGain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    lfo.start(now);

    osc.stop(now + duration);
    overtone.stop(now + duration);
    lfo.stop(now + duration);
}

/**
 * Heavy, metallic car-crash impact sound for bumping into a car in the Runner level:
 * Combines a deep low-end collision thud, a crunchy noise burst for debris/impact,
 * and brief inharmonic metallic clangs for fender crunch.
 */
export function playCarCrash(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const crashDuration = 0.42;

    // 1. Deep low-end impact thud (165Hz -> 32Hz)
    const thudDur = 0.24;
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();

    thudOsc.type = "triangle";
    thudOsc.frequency.setValueAtTime(165, now);
    thudOsc.frequency.exponentialRampToValueAtTime(32, now + thudDur);

    thudGain.gain.setValueAtTime(0.75, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + thudDur);

    thudOsc.connect(thudGain);
    thudGain.connect(ctx.destination);

    thudOsc.start(now);
    thudOsc.stop(now + thudDur);

    // 2. Crunchy impact noise burst (metal crumple + debris)
    const bufferSize = Math.floor(ctx.sampleRate * crashDuration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    let heldSample = 0;
    for (let i = 0; i < bufferSize; i++) {
        const t = i / bufferSize;
        if (i % 3 === 0) {
            heldSample = Math.random() * 2 - 1;
        }
        const white = Math.random() * 2 - 1;
        const raw = 0.55 * heldSample + 0.45 * white;
        const env = t < 0.04 ? 1.0 : Math.pow(1 - (t - 0.04) / 0.96, 1.8);
        output[i] = Math.tanh(raw * 2.0) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(3200, now);
    lowpass.frequency.exponentialRampToValueAtTime(900, now + 0.12);
    lowpass.frequency.exponentialRampToValueAtTime(320, now + crashDuration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.65, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.005, now + crashDuration);

    noise.connect(lowpass);
    lowpass.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + crashDuration);

    // 3. Short inharmonic metallic clang overtones for fender crunch
    const metallicFreqs = [
        { start: 540, end: 290, dur: 0.15, vol: 0.18 },
        { start: 830, end: 410, dur: 0.12, vol: 0.14 }
    ];

    metallicFreqs.forEach(({ start, end, dur, vol }) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(start, now);
        osc.frequency.exponentialRampToValueAtTime(end, now + dur);

        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1100, now);
        filter.Q.setValueAtTime(2.0, now);

        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + dur);
    });
}

/**
 * Bright, crisp arcade coin-pickup "b-ding!" ping for collecting coins in the Runner level.
 */
export function playCoinPing(scene: Phaser.Scene): void {
    const ctx = getAudioContext(scene);
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
        { freq: 987.77, delay: 0, duration: 0.075, volume: 0.24 }, // B5
        { freq: 1318.51, delay: 0.065, duration: 0.22, volume: 0.26 } // E6
    ];

    notes.forEach(({ freq, delay, duration, volume }) => {
        const start = now + delay;

        // Primary bright sine ping
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(volume, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + duration);

        // Subtle triangle octave shimmer for metallic coin sparkle
        const shimmer = ctx.createOscillator();
        const shimmerGain = ctx.createGain();
        shimmer.type = "triangle";
        shimmer.frequency.setValueAtTime(freq * 2, start);

        shimmerGain.gain.setValueAtTime(0.001, start);
        shimmerGain.gain.linearRampToValueAtTime(volume * 0.25, start + 0.006);
        shimmerGain.gain.exponentialRampToValueAtTime(0.001, start + duration * 0.65);

        shimmer.connect(shimmerGain);
        shimmerGain.connect(ctx.destination);

        shimmer.start(start);
        shimmer.stop(start + duration * 0.65);
    });
}
