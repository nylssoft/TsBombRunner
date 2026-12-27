import type { InputState } from "./engine";
import {
    bindingPressed, gamepadActions,
    type GamepadAction, type GamepadMapping, type GamepadSnapshot,
} from "./gamepad-mapping";

const deadzone = 0.5;

interface PadState {
    id: string;
    previous: Set<GamepadAction>;
    emitted: Set<GamepadAction>;
}

export class GamepadControls {
    private readonly pads = new Map<number, PadState>();

    constructor(
        private readonly setInput: (action: keyof InputState, pressed: boolean, source: string) => void,
        private readonly changeInitialDown: () => void,
        private readonly togglePause: () => void,
        private readonly mappings: Map<string, GamepadMapping> = new Map(),
    ) {}

    setMapping(id: string, mapping: GamepadMapping): void {
        this.mappings.set(id, mapping);
        for (const [index, state] of this.pads) {
            if (state.id !== id) continue;
            this.release(index, state);
            this.pads.delete(index);
        }
    }

    private release(index: number, state: PadState): void {
        for (const action of state.emitted) {
            if (action !== "down" && action !== "pause") {
                this.setInput(action, false, `gamepad:${index}`);
            }
        }
        state.emitted.clear();
    }

    suspend(): void {
        for (const [index, state] of this.pads) this.release(index, state);
    }

    poll(gamepads: readonly (GamepadSnapshot | null)[], enabled: boolean): void {
        const seen = new Set<number>();
        for (const pad of gamepads) {
            if (!pad || !pad.connected) continue;
            const mapping = pad.mapping === "standard" ? undefined : this.mappings.get(pad.id);
            if (pad.mapping !== "standard" && !mapping) continue;
            seen.add(pad.index);
            let state = this.pads.get(pad.index);
            if (state && state.id !== pad.id) {
                this.release(pad.index, state);
                this.pads.delete(pad.index);
                state = undefined;
            }
            if (!state) {
                state = { id: pad.id, previous: new Set(), emitted: new Set() };
                this.pads.set(pad.index, state);
            }

            const pressed = (index: number) => pad.buttons[index]?.pressed === true;
            const current = new Set<GamepadAction>();
            if (mapping) {
                for (const action of gamepadActions) {
                    const binding = mapping[action];
                    if (binding && bindingPressed(pad, binding)) current.add(action);
                }
            } else {
                if (pressed(14) || (pad.axes[0] ?? 0) <= -deadzone) current.add("left");
                if (pressed(15) || (pad.axes[0] ?? 0) >= deadzone) current.add("right");
                if (pressed(12) || (pad.axes[1] ?? 0) <= -deadzone) current.add("up");
                if (pressed(13) || (pad.axes[1] ?? 0) >= deadzone) current.add("down");
                if (pressed(0)) current.add("fire");
                if (pressed(9)) current.add("pause");
            }

            if (!enabled) this.release(pad.index, state);
            for (const action of gamepadActions) {
                if (!current.has(action) && state.emitted.delete(action)) {
                    if (action !== "down" && action !== "pause") {
                        this.setInput(action, false, `gamepad:${pad.index}`);
                    }
                } else if (enabled && current.has(action) && !state.previous.has(action)) {
                    state.emitted.add(action);
                    if (action === "down") this.changeInitialDown();
                    else if (action === "pause") this.togglePause();
                    else this.setInput(action, true, `gamepad:${pad.index}`);
                }
            }
            state.previous = current;
        }

        for (const [index, state] of this.pads) {
            if (seen.has(index)) continue;
            this.release(index, state);
            this.pads.delete(index);
        }
    }
}
