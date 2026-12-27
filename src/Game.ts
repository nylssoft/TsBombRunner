import { ArrowLeft, ArrowRight, CircleHelp, Pause, Play, RotateCcw, Volume2, VolumeX, createIcons } from "lucide";
import { version } from "../package.json";
import originalMemoryUrl from "../analysis/bomb-runner-relocated-memory-unverified.bin?url";
import { GameAudio } from "./audio";
import { GameEngine, type InputState } from "./engine";
import { GamepadControls } from "./gamepad-controls";
import { parseGamepadMappings, type GamepadMapping } from "./gamepad-mapping";
import { GamepadSetup } from "./gamepad-setup";
import { getHelpText } from "./Help";
import { fetchRemoteHighScores, submitHighScore } from "./highscore-api";
import { getLanguage } from "./Localization";
import {
    insertHighScore,
    parseHighScores,
    qualifiesForHighScore,
    type HighScoreEntry,
} from "./highscores";
import { GameRenderer } from "./renderer";
import { bindTouchControls } from "./touch-controls";
import "bootstrap/dist/css/bootstrap.min.css";
import "@fontsource/press-start-2p/latin-400.css";
import "./Game.css";

const canvas = document.querySelector<HTMLCanvasElement>("#playground");
const helpButton = document.querySelector<HTMLButtonElement>("#help");
const helpModal = document.querySelector<HTMLDivElement>("#help-modal");
const helpContent = document.querySelector<HTMLDivElement>("#help-content");
const helpTitle = document.querySelector<HTMLHeadingElement>("#help-modal-title");
const helpCloseButton = document.querySelector<HTMLButtonElement>("#help-close-button");
const helpCloseText = document.querySelector<HTMLButtonElement>("#help-close-text");
const appVersion = document.querySelector<HTMLElement>("#app-version");
const pauseButton = document.querySelector<HTMLButtonElement>("#pause");
const restartButton = document.querySelector<HTMLButtonElement>("#restart");
const muteButton = document.querySelector<HTMLButtonElement>("#mute");
const status = document.querySelector<HTMLElement>("#status");
const gameShell = document.querySelector<HTMLElement>(".game-shell");
if (!canvas || !helpButton || !helpModal || !helpContent || !helpTitle || !helpCloseButton || !helpCloseText || !appVersion ||
    !pauseButton || !restartButton || !muteButton || !status || !gameShell) {
    throw new Error("The game controls could not be initialized.");
}

appVersion.textContent = `Version ${version}`;

gameShell.addEventListener("contextmenu", (event) => {
    if (event.target instanceof Element && event.target.closest(".tool-button")) return;
    event.preventDefault();
});

const language = getLanguage();
document.documentElement.lang = language;
const isGerman = language === "de";
helpButton.title = isGerman ? "Hilfe" : "Help";
helpButton.setAttribute("aria-label", helpButton.title);
helpTitle.textContent = isGerman ? "Spielanleitung" : "How to play";
helpCloseButton.setAttribute("aria-label", isGerman ? "Hilfe schließen" : "Close help");
helpCloseText.textContent = isGerman ? "Schließen" : "Close";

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
const icons = { ArrowLeft, ArrowRight, CircleHelp, Pause, Play, RotateCcw, Volume2, VolumeX };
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
let resumeAfterHelp = false;
let gamepadSetup: GamepadSetup | undefined;
const updateInterval = 1000 / 440;
const gamepadStorageKey = "bomb-runner-gamepad-mappings";

function loadGamepadMappings(): Map<string, GamepadMapping> {
    try {
        const stored = localStorage.getItem(gamepadStorageKey);
        return stored === null ? new Map() : parseGamepadMappings(stored);
    } catch (error) {
        console.warn("Could not load gamepad mappings.", error);
        return new Map();
    }
}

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
    updateTouchLabels();
    handledGameOver = false;
    attractStartedAt = undefined;
    game.start();
    gameShell!.classList.add("is-playing");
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
    const entry = {
        initials: pendingHighScore.initials.join(""),
        score: pendingHighScore.score,
    };
    const level = game.levelIndex + 1;
    highScores = insertHighScore(highScores, entry);
    game.highScore = Math.max(game.highScore, highScores[0]?.score ?? 0);
    saveHighScores();
    pendingHighScore = undefined;
    updateTouchLabels();
    attractStartedAt = undefined;
    status!.textContent = "SAVING SCORE";
    void storeHighScore(entry, level);
}

async function storeHighScore(entry: HighScoreEntry, level: number): Promise<void> {
    let accepted: boolean;
    try {
        accepted = await submitHighScore(entry, level);
    } catch (error) {
        console.error("Could not save the high score to the API; keeping the local copy.", error);
        if (game?.status === "gameover") status!.textContent = "SAVED LOCALLY";
        return;
    }

    if (!accepted) {
        console.warn("The API did not accept the high score.");
        if (game?.status === "gameover") status!.textContent = "SCORE NOT ACCEPTED";
    } else if (game?.status === "gameover") {
        status!.textContent = "SCORE SAVED";
    }

    try {
        highScores = await fetchRemoteHighScores();
        if (game) game.highScore = Math.max(game.highScore, highScores[0]?.score ?? 0);
        saveHighScores();
    } catch (error) {
        console.error("Could not refresh the API high-score table.", error);
    }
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

const gamepadMappings = loadGamepadMappings();
const gamepadControls = new GamepadControls(
    setInput,
    () => changeInitial(-1),
    () => pauseButton.click(),
    gamepadMappings,
);

function saveGamepadMapping(id: string, mapping: GamepadMapping): boolean {
    const updated = new Map(gamepadMappings);
    updated.set(id, mapping);
    try {
        localStorage.setItem(gamepadStorageKey, JSON.stringify([...updated]));
    } catch (error) {
        console.error("Could not save gamepad mapping.", error);
        return false;
    }
    gamepadControls.setMapping(id, mapping);
    return true;
}

window.addEventListener("keydown", (event) => {
    if (helpModal.classList.contains("show")) return;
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
    gamepadControls.suspend();
    clearInputs();
});

const leftButton = document.querySelector<HTMLButtonElement>('[data-action="left"]');
const rightButton = document.querySelector<HTMLButtonElement>('[data-action="right"]');
const fireButton = document.querySelector<HTMLButtonElement>('[data-action="fire"]');
const highJumpButton = document.querySelector<HTMLButtonElement>('[data-action="high-jump"]');
if (!leftButton || !rightButton || !fireButton || !highJumpButton) {
    throw new Error("The touch controls could not be initialized.");
}

function updateTouchLabels(): void {
    const entering = !!pendingHighScore;
    gameShell!.classList.toggle("entering-high-score", entering);
    for (const [button, label] of [
        [fireButton!, entering ? "Save initials" : "Jump"],
        [highJumpButton!, entering ? "Change letter" : "High jump"],
    ] as const) {
        button.title = label;
        button.setAttribute("aria-label", label);
    }
}

bindTouchControls(
    { left: leftButton, right: rightButton, fire: fireButton, highJump: highJumpButton },
    setInput,
    () => !!pendingHighScore,
);

async function showHelp(): Promise<void> {
    const { default: Modal } = await import("bootstrap/js/dist/modal");
    helpContent!.innerHTML = getHelpText(language);
    const setup = helpContent!.querySelector<HTMLElement>("#gamepad-setup");
    if (!setup) throw new Error("The gamepad configuration could not be initialized.");
    gamepadSetup = new GamepadSetup(setup, language, saveGamepadMapping);
    const modal = Modal.getOrCreateInstance(helpModal!);
    modal.show();
    resumeAfterHelp = !!game && game.status === "playing" && !paused;
    if (resumeAfterHelp) {
        paused = true;
        audio.stop();
        clearInputs();
        status!.textContent = "PAUSED";
        renderPauseButton();
    }
}

helpButton.addEventListener("click", () => {
    void showHelp().catch((error: unknown) => {
        status!.textContent = "HELP ERROR";
        console.error("Could not open the help page.", error);
    });
});
helpModal.addEventListener("hidden.bs.modal", () => {
    gamepadSetup = undefined;
    if (!resumeAfterHelp) return;
    resumeAfterHelp = false;
    if (game?.status !== "playing") return;
    paused = false;
    status.textContent = "PLAYING";
    renderPauseButton();
});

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
    const gamepads = navigator.getGamepads?.() ?? [];
    const focused = document.hasFocus() && !document.hidden;
    gamepadSetup?.poll(gamepads, focused);
    gamepadControls.poll(
        gamepads,
        focused && !helpModal!.classList.contains("show"),
    );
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
            gameShell!.classList.remove("is-playing");
            attractStartedAt = undefined;
            if (qualifiesForHighScore(highScores, game.score)) {
                pendingHighScore = { score: game.score, initials: ["A", "A", "A"], cursor: 0 };
                updateTouchLabels();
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
        try {
            highScores = await fetchRemoteHighScores();
            saveHighScores();
        } catch (error) {
            console.warn("Could not load API high scores; using the local table.", error);
        }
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
