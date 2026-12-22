import { ArrowLeft, ArrowRight, ArrowUp, CircleDot, Pause, Play, RotateCcw, Volume2, VolumeX, createIcons } from "lucide";
import originalMemoryUrl from "../analysis/bomb-runner-relocated-memory-unverified.bin?url";
import { GameAudio } from "./audio";
import { GameEngine, type InputState } from "./engine";
import {
    insertHighScore,
    parseHighScores,
    qualifiesForHighScore,
    type HighScoreEntry,
} from "./highscores";
import { GameRenderer } from "./renderer";
import { bindTouchControls } from "./touch-controls";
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
let highScores: HighScoreEntry[] = [];
let pendingHighScore: { score: number; initials: string[]; cursor: number } | undefined;
let handledGameOver = false;
let attractStartedAt: number | undefined;
const updateInterval = 1000 / 440;

function saveHighScores(): void {
    try {
        localStorage.setItem("bomb-runner-high-scores", JSON.stringify(highScores));
    } catch (error) {
        console.warn("Could not save the high-score table.", error);
    }
}

function loadHighScores(): HighScoreEntry[] {
    try {
        const stored = localStorage.getItem("bomb-runner-high-scores");
        if (stored !== null) {
            try {
                return parseHighScores(stored);
            } catch (error) {
                console.warn("Could not read the saved high-score table.", error);
                return [];
            }
        }

        const legacy = localStorage.getItem("bomb-runner-high-score");
        const score = Number(legacy);
        if (legacy !== null && Number.isSafeInteger(score) && score > 0) {
            const migrated = [{ initials: "AAA", score }];
            try {
                localStorage.setItem("bomb-runner-high-scores", JSON.stringify(migrated));
            } catch (error) {
                console.warn("Could not migrate the saved high score.", error);
            }
            return migrated;
        }
    } catch (error) {
        console.warn("Could not load the saved high-score table.", error);
    }
    return [];
}

function clearInputs(): void {
    for (const action of Object.keys(activeInputs) as (keyof InputState)[]) {
        activeInputs[action].clear();
        input[action] = false;
    }
}

function startGame(): void {
    if (!game) return;
    pendingHighScore = undefined;
    handledGameOver = false;
    attractStartedAt = undefined;
    game.start();
    status!.textContent = "PLAYING";
    paused = false;
    renderPauseButton();
}

function moveInitialCursor(direction: number): void {
    if (!pendingHighScore) return;
    pendingHighScore.cursor = (pendingHighScore.cursor + direction + 3) % 3;
}

function changeInitial(direction: number): void {
    if (!pendingHighScore) return;
    const index = pendingHighScore.cursor;
    const letter = pendingHighScore.initials[index].charCodeAt(0) - 65;
    pendingHighScore.initials[index] = String.fromCharCode(65 + (letter + direction + 26) % 26);
}

function confirmHighScore(): void {
    if (!game || !pendingHighScore) return;
    highScores = insertHighScore(highScores, {
        initials: pendingHighScore.initials.join(""),
        score: pendingHighScore.score,
    });
    game.highScore = Math.max(game.highScore, highScores[0]?.score ?? 0);
    saveHighScores();
    pendingHighScore = undefined;
    attractStartedAt = undefined;
    status!.textContent = "GAME OVER";
}

function renderPauseButton(): void {
    if (!pauseButton) return;
    pauseButton.innerHTML = `<i data-lucide="${paused ? "play" : "pause"}"></i>`;
    pauseButton.title = paused ? "Resume" : "Pause";
    pauseButton.setAttribute("aria-label", pauseButton.title);
    createIcons({ icons });
}

function setInput(action: keyof InputState, pressed: boolean, source: string): void {
    if (pendingHighScore) {
        if (!pressed) return;
        if (action === "left") moveInitialCursor(-1);
        else if (action === "right") moveInitialCursor(1);
        else if (action === "up") changeInitial(1);
        else if (action === "fire") confirmHighScore();
        return;
    }
    if (pressed) activeInputs[action].add(source);
    else activeInputs[action].delete(source);
    input[action] = activeInputs[action].size > 0;
    if (pressed) audio.unlock();
    if (action === "fire" && pressed && game && game.status !== "playing") {
        startGame();
    }
}

window.addEventListener("keydown", (event) => {
    if (event.code === "ArrowDown" && pendingHighScore) {
        event.preventDefault();
        if (!event.repeat) changeInitial(-1);
        return;
    }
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

const fireButton = document.querySelector<HTMLButtonElement>('[data-action="fire"]');
if (!fireButton) throw new Error("The fire control could not be initialized.");
bindTouchControls(
    document.querySelectorAll<HTMLButtonElement>("[data-action]"),
    fireButton,
    setInput,
    () => game?.status === "playing" && !pendingHighScore,
);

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
    startGame();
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
        if (game.status === "gameover" && !handledGameOver) {
            handledGameOver = true;
            attractStartedAt = undefined;
            if (qualifiesForHighScore(highScores, game.score)) {
                pendingHighScore = { score: game.score, initials: ["A", "A", "A"], cursor: 0 };
                clearInputs();
                status!.textContent = "NEW HIGH SCORE";
            } else {
                status!.textContent = "GAME OVER";
            }
        }
    }
    if (game.status !== "playing" && !pendingHighScore) attractStartedAt ??= time;
    renderer.draw(game, time, paused, highScores, pendingHighScore, time - (attractStartedAt ?? time));
    requestAnimationFrame(frame);
}

async function initialize(): Promise<void> {
    try {
        const response = await fetch(originalMemoryUrl);
        if (!response.ok) throw new Error(`Original game data: ${response.status}`);
        const memory = new Uint8Array(await response.arrayBuffer());
        await document.fonts.load('8px "Press Start 2P"');
        game = new GameEngine(memory);
        highScores = loadHighScores();
        game.highScore = highScores[0]?.score ?? 0;
        renderer = new GameRenderer(canvas!, memory);
        status!.textContent = "READY";
        requestAnimationFrame(frame);
    } catch (error) {
        status!.textContent = "DATA ERROR";
        console.error(error);
    }
}

void initialize();
