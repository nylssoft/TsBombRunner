import type { InputState } from "./engine";

type Action = keyof InputState;
type SetInput = (action: Action, pressed: boolean, source: string) => void;

export function bindTouchControls(
    buttons: { left: HTMLButtonElement; right: HTMLButtonElement; fire: HTMLButtonElement; highJump: HTMLButtonElement },
    setInput: SetInput,
    isEnteringHighScore: () => boolean,
): void {
    const pressedPointers = new Map<HTMLButtonElement, Set<number>>();

    function highlight(button: HTMLButtonElement, pointerId: number, pressed: boolean): void {
        let pointers = pressedPointers.get(button);
        if (!pointers) {
            pointers = new Set();
            pressedPointers.set(button, pointers);
        }
        if (pressed) pointers.add(pointerId);
        else pointers.delete(pointerId);
        button.classList.toggle("is-pressed", pointers.size > 0);
    }

    for (const [name, button] of Object.entries(buttons)) {
        const activePointers = new Map<number, { actions: Action[]; button: HTMLButtonElement }>();
        button.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            let actions: Action[];
            if (name === "highJump") actions = isEnteringHighScore() ? ["up"] : ["up", "fire"];
            else if (name === "left" || name === "right" || name === "fire") actions = [name];
            else throw new Error(`Unknown touch control: ${name}`);
            activePointers.set(event.pointerId, { actions, button });
            highlight(button, event.pointerId, true);
            for (const action of actions) setInput(action, true, `pointer:${event.pointerId}`);
        });
        if (name === "left" || name === "right") {
            button.addEventListener("pointermove", (event) => {
                const pointer = activePointers.get(event.pointerId);
                if (!pointer) return;
                const midpoint = (buttons.left.getBoundingClientRect().right + buttons.right.getBoundingClientRect().left) / 2;
                const direction = event.clientX < midpoint - 4 ? "left"
                    : event.clientX > midpoint + 4 ? "right" : undefined;
                if (!direction || direction === pointer.actions[0]) return;
                const source = `pointer:${event.pointerId}`;
                setInput(pointer.actions[0], false, source);
                highlight(pointer.button, event.pointerId, false);
                pointer.actions = [direction];
                pointer.button = buttons[direction];
                highlight(pointer.button, event.pointerId, true);
                setInput(direction, true, source);
            });
        }
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
            button.addEventListener(name, (event) => {
                const pointerId = (event as PointerEvent).pointerId;
                const pointer = activePointers.get(pointerId);
                if (!pointer) return;
                activePointers.delete(pointerId);
                highlight(pointer.button, pointerId, false);
                for (const action of pointer.actions) setInput(action, false, `pointer:${pointerId}`);
            });
        }
    }
}
