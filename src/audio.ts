import collectUrl from "./sid-collect.wav?url";
import eatUrl from "./sid-eat.wav?url";
import powerUrl from "./sid-power.wav?url";
import hoverUrl from "./sid-hover.wav?url";
import deathUrl from "./sid-death.wav?url";
import levelUrl from "./sid-level.wav?url";
import type { GameSound } from "./engine";

const urls: Record<GameSound, string> = {
    collect: collectUrl,
    eat: eatUrl,
    power: powerUrl,
    hover: hoverUrl,
    death: deathUrl,
    level: levelUrl,
};

export class GameAudio {
    private context: AudioContext | undefined;
    private output: GainNode | undefined;
    private current: AudioBufferSourceNode | undefined;
    private buffers = new Map<GameSound, AudioBuffer>();
    private muted = false;

    unlock(): void {
        if (!this.context) {
            this.context = new AudioContext();
            this.output = this.context.createGain();
            this.output.gain.value = this.muted ? 0 : 1;
            this.output.connect(this.context.destination);
            for (const [name, url] of Object.entries(urls) as [GameSound, string][]) {
                void fetch(url)
                    .then((response) => {
                        if (!response.ok) throw new Error(`Sound ${name}: ${response.status}`);
                        return response.arrayBuffer();
                    })
                    .then((data) => this.context!.decodeAudioData(data))
                    .then((buffer) => this.buffers.set(name, buffer))
                    .catch((error: unknown) => console.error(error));
            }
        }
        if (this.context.state === "suspended") void this.context.resume();
    }

    setMuted(muted: boolean): void {
        this.muted = muted;
        if (this.output) this.output.gain.value = muted ? 0 : 1;
    }

    stop(): void {
        if (this.current) {
            this.current.stop();
            this.current = undefined;
        }
    }

    play(sound: GameSound): void {
        const buffer = this.buffers.get(sound);
        if (!this.context || !this.output || !buffer || this.muted) return;
        this.stop();
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.output);
        source.onended = () => {
            if (this.current === source) this.current = undefined;
        };
        this.current = source;
        source.start();
    }
}