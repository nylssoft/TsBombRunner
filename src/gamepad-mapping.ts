import type { InputState } from "./engine";

export type GamepadAction = keyof InputState | "down" | "pause";
export type GamepadSnapshot = Pick<Gamepad, "index" | "id" | "mapping" | "connected" | "axes" | "buttons">;
export type GamepadBinding =
    | { type: "button"; index: number }
    | { type: "axis"; index: number; direction: -1 | 1; neutral: number };
export type GamepadMapping = Record<"left" | "right" | "up" | "fire", GamepadBinding> &
    Partial<Record<"down" | "pause", GamepadBinding>>;

export const gamepadActions: GamepadAction[] = ["left", "right", "up", "down", "fire", "pause"];
const requiredActions: GamepadAction[] = ["left", "right", "up", "fire"];
const threshold = 0.5;
const releaseThreshold = 0.18;

export function bindingPressed(pad: GamepadSnapshot, binding: GamepadBinding): boolean {
    if (binding.type === "button") return pad.buttons[binding.index]?.pressed === true;
    const value = pad.axes[binding.index];
    return value !== undefined && (value - binding.neutral) * binding.direction >= threshold;
}

function isBinding(value: unknown): value is GamepadBinding {
    if (!value || typeof value !== "object") return false;
    const binding = value as Record<string, unknown>;
    if (typeof binding.index !== "number" || !Number.isSafeInteger(binding.index) || binding.index < 0) return false;
    if (binding.type === "button") return true;
    return binding.type === "axis" && (binding.direction === -1 || binding.direction === 1) &&
        typeof binding.neutral === "number" && Number.isFinite(binding.neutral) &&
        binding.neutral >= -1 && binding.neutral <= 1;
}

function sameBinding(a: GamepadBinding, b: GamepadBinding): boolean {
    return a.type === b.type && a.index === b.index &&
        (a.type === "button" || (b.type === "axis" && a.direction === b.direction));
}

export function isGamepadMapping(value: unknown): value is GamepadMapping {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const mapping = value as Record<string, unknown>;
    const bindings: GamepadBinding[] = [];
    for (const action of gamepadActions) {
        const binding = mapping[action];
        if (binding === undefined && !requiredActions.includes(action)) continue;
        if (!isBinding(binding) || bindings.some((other) => sameBinding(binding, other))) return false;
        bindings.push(binding);
    }
    return true;
}

export function parseGamepadMappings(json: string): Map<string, GamepadMapping> {
    const entries: unknown = JSON.parse(json);
    if (!Array.isArray(entries)) throw new Error("Invalid gamepad mappings.");
    const mappings = new Map<string, GamepadMapping>();
    for (const entry of entries) {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" ||
            !isGamepadMapping(entry[1]) || mappings.has(entry[0])) {
            throw new Error("Invalid gamepad mapping entry.");
        }
        mappings.set(entry[0], entry[1]);
    }
    return mappings;
}

export class GamepadCalibration {
    private readonly neutral: number[];
    private previousButtons: boolean[];
    private previousAxes: number[];
    private readonly bindings: Partial<Record<GamepadAction, GamepadBinding>> = {};
    private candidate: GamepadBinding | undefined;
    private candidateReleased = false;
    private step = 0;

    constructor(pad: GamepadSnapshot) {
        this.neutral = [...pad.axes];
        this.previousButtons = pad.buttons.map((button) => button.pressed);
        this.previousAxes = [...pad.axes];
    }

    get action(): GamepadAction | undefined {
        return gamepadActions[this.step];
    }

    get pending(): GamepadBinding | undefined {
        return this.candidate;
    }

    get mapping(): GamepadMapping | undefined {
        return !this.action && isGamepadMapping(this.bindings) ? this.bindings : undefined;
    }

    synchronize(pad: GamepadSnapshot): void {
        this.previousButtons = pad.buttons.map((button) => button.pressed);
        this.previousAxes = [...pad.axes];
    }

    skip(): void {
        if (this.action === "down" || this.action === "pause") {
            this.candidate = undefined;
            this.candidateReleased = false;
            this.step++;
        }
    }

    retry(pad: GamepadSnapshot): void {
        this.candidate = undefined;
        this.candidateReleased = false;
        this.synchronize(pad);
    }

    poll(pad: GamepadSnapshot): "candidate" | "confirmed" | "duplicate" | undefined {
        const action = this.action;
        if (!action) return undefined;
        if (this.candidate) {
            const binding = this.candidate;
            const value = binding.type === "button"
                ? Number(pad.buttons[binding.index]?.pressed === true)
                : ((pad.axes[binding.index] ?? binding.neutral) - binding.neutral) * binding.direction;
            this.synchronize(pad);
            if (value <= releaseThreshold) this.candidateReleased = true;
            else if (this.candidateReleased && value >= threshold) {
                this.bindings[action] = binding;
                this.candidate = undefined;
                this.candidateReleased = false;
                this.step++;
                return "confirmed";
            }
            return undefined;
        }
        let binding: GamepadBinding | undefined;
        for (let index = 0; index < pad.buttons.length; index++) {
            if (pad.buttons[index].pressed && !this.previousButtons[index]) {
                binding = { type: "button", index };
                break;
            }
        }
        if (!binding) {
            for (let index = 0; index < pad.axes.length; index++) {
                const neutral = this.neutral[index];
                if (neutral === undefined) continue;
                const value = pad.axes[index] - neutral;
                const previous = (this.previousAxes[index] ?? neutral) - neutral;
                const direction = value < 0 ? -1 : 1;
                if (value * direction >= threshold && previous * direction < threshold) {
                    binding = { type: "axis", index, direction, neutral };
                    break;
                }
            }
        }
        this.synchronize(pad);
        if (!binding) return undefined;
        if (Object.values(this.bindings).some((other) => sameBinding(binding, other))) return "duplicate";
        this.candidate = binding;
        this.candidateReleased = false;
        return "candidate";
    }
}
