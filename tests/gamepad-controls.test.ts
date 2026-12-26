import assert from "node:assert/strict";
import test from "node:test";
import { GamepadControls } from "../src/gamepad-controls";

type Pad = NonNullable<Parameters<GamepadControls["poll"]>[0][number]>;

function pad(index = 0): Pad {
    return {
        index,
        id: `controller-${index}`,
        mapping: "standard",
        connected: true,
        axes: [0, 0],
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
}

function press(controller: Pad, index: number, pressed = true): void {
    controller.buttons[index] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
}

function setup() {
    const calls: string[] = [];
    const controls = new GamepadControls(
        (action, pressed, source) => calls.push(`${source}:${action}:${pressed}`),
        () => calls.push("down"),
        () => calls.push("pause"),
    );
    return { controls, calls };
}

test("maps the stick, D-pad and fire with a deadzone and releases only when both controls are neutral", () => {
    const { controls, calls } = setup();
    const controller = pad();
    controller.axes[0] = -0.49;
    controls.poll([controller], true);
    controller.axes[0] = -0.5;
    controller.axes[1] = -0.8;
    press(controller, 0);
    controls.poll([controller], true);
    press(controller, 14);
    controller.axes[0] = 0;
    controls.poll([controller], true);
    press(controller, 14, false);
    controller.axes[1] = 0;
    press(controller, 0, false);
    controls.poll([controller], true);
    assert.deepEqual(calls, [
        "gamepad:0:left:true", "gamepad:0:up:true", "gamepad:0:fire:true",
        "gamepad:0:left:false", "gamepad:0:up:false", "gamepad:0:fire:false",
    ]);
});

test("down and pause fire once per press, including when re-enabled", () => {
    const { controls, calls } = setup();
    const controller = pad();
    controller.axes[1] = 1;
    press(controller, 9);
    controls.poll([controller], true);
    controls.poll([controller], true);
    controls.poll([controller], false);
    controls.poll([controller], true);
    assert.deepEqual(calls, ["down", "pause"]);
    controller.axes[1] = 0;
    press(controller, 9, false);
    controls.poll([controller], true);
    press(controller, 13);
    press(controller, 9);
    controls.poll([controller], true);
    assert.deepEqual(calls, ["down", "pause", "down", "pause"]);
});

test("disconnecting one controller releases only its own inputs", () => {
    const { controls, calls } = setup();
    const first = pad(0);
    const second = pad(1);
    press(first, 15);
    press(second, 15);
    controls.poll([first, second], true);
    controls.poll([null, second], true);
    press(second, 15, false);
    controls.poll([null, second], true);
    assert.deepEqual(calls, [
        "gamepad:0:right:true", "gamepad:1:right:true",
        "gamepad:0:right:false", "gamepad:1:right:false",
    ]);
});

test("suspending releases held controls and requires a fresh press", () => {
    const { controls, calls } = setup();
    const controller = pad();
    press(controller, 0);
    controls.poll([controller], true);
    controls.suspend();
    controls.poll([controller], false);
    controls.poll([controller], true);
    press(controller, 0, false);
    controls.poll([controller], true);
    press(controller, 0);
    controls.poll([controller], true);
    assert.deepEqual(calls, [
        "gamepad:0:fire:true", "gamepad:0:fire:false", "gamepad:0:fire:true",
    ]);
});

test("ignores nonstandard gamepads and releases a replaced controller", () => {
    const { controls, calls } = setup();
    const controller = pad();
    press(controller, 0);
    controls.poll([controller], true);
    const replacement = pad();
    replacement.id = "replacement";
    controls.poll([replacement], true);
    replacement.mapping = "";
    press(replacement, 0);
    controls.poll([replacement], true);
    assert.deepEqual(calls, ["gamepad:0:fire:true", "gamepad:0:fire:false"]);
});
