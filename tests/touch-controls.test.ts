import assert from "node:assert/strict";
import test from "node:test";
import { bindTouchControls } from "../src/touch-controls";

class TestButton extends EventTarget {
    readonly classes = new Set<string>();
    readonly classList = {
        toggle: (name: string, enabled: boolean) => {
            if (enabled) this.classes.add(name);
            else this.classes.delete(name);
        },
    };

    constructor(readonly left: number, readonly right: number) {
        super();
    }

    setPointerCapture(): void {}

    getBoundingClientRect() {
        return { left: this.left, right: this.right };
    }

    pointer(type: string, pointerId: number, x = 0): void {
        const event = new Event(type, { cancelable: true });
        Object.assign(event, { pointerId, clientX: x });
        this.dispatchEvent(event);
    }
}

function setup(isEnteringHighScore: () => boolean = () => false) {
    const left = new TestButton(0, 56);
    const right = new TestButton(64, 120);
    const fire = new TestButton(124, 196);
    const highJump = new TestButton(200, 272);
    const calls: [string, boolean, string][] = [];
    bindTouchControls(
        { left, right, fire, highJump } as unknown as Parameters<typeof bindTouchControls>[0],
        (action, pressed, source) => calls.push([action, pressed, source]),
        isEnteringHighScore,
    );
    return { left, right, fire, highJump, calls };
}

test("sliding between directions switches input and pressed highlight without lifting", () => {
    const { left, right, calls } = setup();
    left.pointer("pointerdown", 1, 30);
    assert.equal(left.classes.has("is-pressed"), true);
    left.pointer("pointermove", 1, 62);
    assert.equal(left.classes.has("is-pressed"), true);
    left.pointer("pointermove", 1, 80);
    assert.equal(left.classes.has("is-pressed"), false);
    assert.equal(right.classes.has("is-pressed"), true);
    left.pointer("pointermove", 1, 30);
    left.pointer("pointerup", 1);
    left.pointer("lostpointercapture", 1);
    assert.equal(left.classes.has("is-pressed"), false);
    assert.deepEqual(calls, [
        ["left", true, "pointer:1"], ["left", false, "pointer:1"],
        ["right", true, "pointer:1"], ["right", false, "pointer:1"],
        ["left", true, "pointer:1"], ["left", false, "pointer:1"],
    ]);
});

test("high jump presses Up and Fire together and cancellation releases only its own inputs", () => {
    const { fire, highJump, calls } = setup();
    fire.pointer("pointerdown", 2);
    highJump.pointer("pointerdown", 1);
    highJump.pointer("pointercancel", 1);
    assert.equal(highJump.classes.has("is-pressed"), false);
    assert.equal(fire.classes.has("is-pressed"), true);
    fire.pointer("pointerup", 2);
    assert.deepEqual(calls, [
        ["fire", true, "pointer:2"], ["up", true, "pointer:1"],
        ["fire", true, "pointer:1"], ["up", false, "pointer:1"],
        ["fire", false, "pointer:1"], ["fire", false, "pointer:2"],
    ]);
});

test("high jump changes a letter without confirming during high-score entry", () => {
    const { highJump, fire, calls } = setup(() => true);
    highJump.pointer("pointerdown", 1);
    highJump.pointer("pointerup", 1);
    fire.pointer("pointerdown", 2);
    fire.pointer("pointerup", 2);
    assert.deepEqual(calls, [
        ["up", true, "pointer:1"], ["up", false, "pointer:1"],
        ["fire", true, "pointer:2"], ["fire", false, "pointer:2"],
    ]);
});
