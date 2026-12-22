import { ArrowLeft, ArrowRight, ArrowUp, CircleDot, Pause, Play, RotateCcw, Volume2, VolumeX, createIcons } from "lucide";
import originalMemoryUrl from "../analysis/bomb-runner-relocated-memory-unverified.bin?url";
import { GameAudio } from "./audio";
import { GameEngine, type InputState } from "./engine";
import { GameRenderer } from "./renderer";
import "@fontsource/press-start-2p/latin-400.css";
import "./Game.css";

const canvas = document.querySelector<HTMLCanvasElement>("#playground");
const pauseButton = document.querySelector<HTMLButtonElement>("#pause");
const restartButton = document.querySelector<HTMLButtonElement>("#restart");
const muteButton = document.querySelector<HTMLButtonElement>("#mute");
const status = document.querySelector<HTMLElement>("#status");
if (!canvas || !pauseButton || !restartButton || !muteButton || !status) {
    throw new Error("The game controls could not be initialized.");
}

const input: InputState = { left: false, right: false, up: false, fire: false };
const activeInputs: Record<keyof InputState, Set<string>> = {
    left: new Set(), right: new Set(), up: new Set(), fire: new Set(),
};
const keys = new Map<string, keyof InputState>([
    ["ArrowLeft", "left"], ["KeyA", "left"],
    ["ArrowRight", "right"], ["KeyD", "right"],
    ["ArrowUp", "up"], ["KeyW", "up"],
    ["Space", "fire"], ["Enter", "fire"],
]);
const icons = { ArrowLeft, ArrowRight, ArrowUp, CircleDot, Pause, Play, RotateCcw, Volume2, VolumeX };
createIcons({ icons });
const audio = new GameAudio();

let game: GameEngine | undefined;
let renderer: GameRenderer | undefined;
let paused = false;
let muted = false;
let previousTime = 0;
let accumulator = 0;
let savedHighScore = 0;
const updateInterval = 1000 / 440;

function renderPauseButton(): void {
    if (!pauseButton) return;
    pauseButton.innerHTML = `<i data-lucide="${paused ? "play" : "pause"}"></i>`;
    pauseButton.title = paused ? "Resume" : "Pause";
    pauseButton.setAttribute("aria-label", pauseButton.title);
    createIcons({ icons });
}

function setInput(action: keyof InputState, pressed: boolean, source: string): void {
    if (pressed) activeInputs[action].add(source);
    else activeInputs[action].delete(source);
    input[action] = activeInputs[action].size > 0;
    if (pressed) audio.unlock();
    if (action === "fire" && pressed && game && game.status !== "playing") {
        game.start();
        status!.textContent = "PLAYING";
        paused = false;
        renderPauseButton();
    }
}

window.addEventListener("keydown", (event) => {
    const action = keys.get(event.code);
    if (action) {
        event.preventDefault();
        if (!event.repeat) setInput(action, true, `key:${event.code}`);
    } else if (event.code === "Escape" && !event.repeat) {
        pauseButton.click();
    }
});
window.addEventListener("keyup", (event) => {
    const action = keys.get(event.code);
    if (action) {
        event.preventDefault();
        setInput(action, false, `key:${event.code}`);
    }
});
window.addEventListener("blur", () => {
    for (const action of Object.keys(activeInputs) as (keyof InputState)[]) {
        activeInputs[action].clear();
        input[action] = false;
    }
});

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action]")) {
    const action = button.dataset.action as keyof InputState;
    button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        setInput(action, true, `pointer:${event.pointerId}`);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
        button.addEventListener(name, (event) => setInput(action, false, `pointer:${(event as PointerEvent).pointerId}`));
    }
}

pauseButton.addEventListener("click", () => {
    if (!game || game.status !== "playing") return;
    paused = !paused;
    if (paused) audio.stop();
    status.textContent = paused ? "PAUSED" : "PLAYING";
    renderPauseButton();
});
restartButton.addEventListener("click", () => {
    if (!game) return;
    audio.unlock();
    audio.stop();
    game.start();
    paused = false;
    status.textContent = "PLAYING";
    renderPauseButton();
});
muteButton.addEventListener("click", () => {
    muted = !muted;
    audio.setMuted(muted);
    if (!muted) audio.unlock();
    muteButton.innerHTML = `<i data-lucide="${muted ? "volume-x" : "volume-2"}"></i>`;
    muteButton.title = muted ? "Unmute" : "Mute";
    muteButton.setAttribute("aria-label", muteButton.title);
    createIcons({ icons });
});

function frame(time: number): void {
    if (!game || !renderer) return;
    const elapsed = previousTime ? Math.min(time - previousTime, 100) : 0;
    previousTime = time;
    if (!paused) {
        accumulator += elapsed;
        while (accumulator >= updateInterval) {
            game.step(input);
            accumulator -= updateInterval;
        }
        const sounds = game.takeSounds();
        if (sounds.length) audio.play(sounds[sounds.length - 1]);
        if (game.status === "gameover" && status) status.textContent = "GAME OVER";
        if (game.highScore > savedHighScore) {
            savedHighScore = game.highScore;
            try { localStorage.setItem("bomb-runner-high-score", String(savedHighScore)); } catch { }
        }
    }
    renderer.draw(game, time, paused);
    requestAnimationFrame(frame);
}

async function initialize(): Promise<void> {
    try {
        const response = await fetch(originalMemoryUrl);
        if (!response.ok) throw new Error(`Original game data: ${response.status}`);
        const memory = new Uint8Array(await response.arrayBuffer());
        await document.fonts.load('8px "Press Start 2P"');
        game = new GameEngine(memory);
        try {
            const stored = Number(localStorage.getItem("bomb-runner-high-score"));
            if (Number.isSafeInteger(stored) && stored > 0) game.highScore = savedHighScore = stored;
        } catch { }
        renderer = new GameRenderer(canvas!, memory);
        status!.textContent = "READY";
        requestAnimationFrame(frame);
    } catch (error) {
        status!.textContent = "DATA ERROR";
        console.error(error);
    }
}

void initialize();
