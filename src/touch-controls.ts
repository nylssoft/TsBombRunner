import type { InputState } from "./engine";

type SetInput = (action: keyof InputState, pressed: boolean, source: string) => void;

export function bindTouchControls(
    buttons: Iterable<HTMLButtonElement>,
    fireButton: HTMLButtonElement,
    setInput: SetInput,
    canSlideToFire: () => boolean,
): void {
    for (const button of buttons) {
        const action = button.dataset.action as keyof InputState;
        const activePointers = new Set<number>();
        const slidingFire = new Set<number>();
        button.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            activePointers.add(event.pointerId);
            setInput(action, true, `pointer:${event.pointerId}`);
        });
        if (action === "up") {
            button.addEventListener("pointermove", (event) => {
                if (!activePointers.has(event.pointerId) || !canSlideToFire()) return;
                const bounds = fireButton.getBoundingClientRect();
                const inside = event.clientX >= bounds.left && event.clientX < bounds.right
                    && event.clientY >= bounds.top && event.clientY < bounds.bottom;
                if (inside === slidingFire.has(event.pointerId)) return;
                if (inside) slidingFire.add(event.pointerId);
                else slidingFire.delete(event.pointerId);
                setInput("fire", inside, `pointer:${event.pointerId}`);
            });
        }
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
            button.addEventListener(name, (event) => {
                const pointerId = (event as PointerEvent).pointerId;
                if (!activePointers.delete(pointerId)) return;
                const source = `pointer:${pointerId}`;
                setInput(action, false, source);
                if (slidingFire.delete(pointerId)) setInput("fire", false, source);
            });
        }
    }
}
