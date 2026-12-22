import assert from "node:assert/strict";
import test from "node:test";
import { bindTouchControls } from "../src/touch-controls";

class TestButton extends EventTarget {
    readonly dataset: { action: string };

    constructor(action: string) {
        super();
        this.dataset = { action };
    }

    setPointerCapture(): void {}

    getBoundingClientRect() {
        return { left: 100, right: 164, top: 50, bottom: 100 };
    }

    pointer(type: string, pointerId: number, x = 0, y = 0): void {
        const event = new Event(type, { cancelable: true });
        Object.assign(event, { pointerId, clientX: x, clientY: y });
        this.dispatchEvent(event);
    }
}

function setup(canSlide: () => boolean) {
    const up = new TestButton("up");
    const fire = new TestButton("fire");
    const calls: [string, boolean, string][] = [];
    bindTouchControls(
        [up, fire] as unknown as HTMLButtonElement[],
        fire as unknown as HTMLButtonElement,
        (action, pressed, source) => calls.push([action, pressed, source]),
        canSlide,
    );
    return { up, fire, calls };
}

test("sliding from Up to Fire holds both inputs until the pointer leaves or releases", () => {
    const { up, calls } = setup(() => true);
    up.pointer("pointerdown", 1);
    up.pointer("pointermove", 1, 120, 75);
    up.pointer("pointermove", 1, 130, 75);
    up.pointer("pointermove", 1, 80, 75);
    up.pointer("pointermove", 1, 120, 75);
    up.pointer("pointerup", 1);
    up.pointer("lostpointercapture", 1);
    assert.deepEqual(calls, [
        ["up", true, "pointer:1"],
        ["fire", true, "pointer:1"],
        ["fire", false, "pointer:1"],
        ["fire", true, "pointer:1"],
        ["up", false, "pointer:1"],
        ["fire", false, "pointer:1"],
    ]);
});

test("cancelled pointers release their inputs without affecting another pointer", () => {
    const { up, fire, calls } = setup(() => true);
    fire.pointer("pointerdown", 2);
    up.pointer("pointerdown", 1);
    up.pointer("pointermove", 1, 120, 75);
    up.pointer("pointercancel", 1);
    fire.pointer("pointerup", 2);
    assert.deepEqual(calls, [
        ["fire", true, "pointer:2"],
        ["up", true, "pointer:1"],
        ["fire", true, "pointer:1"],
        ["up", false, "pointer:1"],
        ["fire", false, "pointer:1"],
        ["fire", false, "pointer:2"],
    ]);
});

test("sliding from Up does not trigger Fire when gameplay is inactive", () => {
    const { up, calls } = setup(() => false);
    up.pointer("pointerdown", 1);
    up.pointer("pointermove", 1, 120, 75);
    up.pointer("pointerup", 1);
    assert.deepEqual(calls, [["up", true, "pointer:1"], ["up", false, "pointer:1"]]);
});
