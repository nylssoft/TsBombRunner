import assert from "node:assert/strict";
import test from "node:test";
import { GamepadControls } from "../src/gamepad-controls";
import { GamepadCalibration, parseGamepadMappings } from "../src/gamepad-mapping";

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

test("calibrates axis directions and buttons, rejects duplicates, and restores a saved mapping", () => {
    const controller = pad();
    controller.mapping = "";
    controller.axes = [0, 0, -1];
    const wizard = new GamepadCalibration(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), "candidate");
    assert.equal(wizard.action, "left");
    assert.equal(wizard.poll(controller), undefined);
    controller.axes[0] = 0;
    wizard.poll(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), "confirmed");
    assert.equal(wizard.action, "right");
    controller.axes[0] = 0;
    wizard.poll(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), "duplicate");
    controller.axes[0] = 1;
    assert.equal(wizard.poll(controller), "candidate");
    controller.axes[0] = 0;
    wizard.poll(controller);
    controller.axes[0] = 1;
    assert.equal(wizard.poll(controller), "confirmed");
    controller.axes[0] = 0;
    wizard.poll(controller);
    controller.axes[1] = -1;
    assert.equal(wizard.poll(controller), "candidate");
    controller.axes[1] = 0;
    wizard.poll(controller);
    controller.axes[1] = -1;
    assert.equal(wizard.poll(controller), "confirmed");
    press(controller, 6);
    assert.equal(wizard.poll(controller), "candidate");
    wizard.skip();
    assert.equal(wizard.pending, undefined);
    press(controller, 6, false);
    wizard.poll(controller);
    press(controller, 2);
    assert.equal(wizard.poll(controller), "candidate");
    assert.equal(wizard.mapping, undefined);
    press(controller, 2, false);
    wizard.poll(controller);
    press(controller, 2);
    assert.equal(wizard.poll(controller), "confirmed");
    assert.equal(wizard.action, "pause");
    controller.axes[2] = 0;
    assert.equal(wizard.poll(controller), "candidate");
    controller.axes[2] = -1;
    wizard.poll(controller);
    controller.axes[2] = 0;
    assert.equal(wizard.poll(controller), "confirmed");
    assert.ok(wizard.mapping);

    const saved = JSON.stringify([[controller.id, wizard.mapping]]);
    const mappings = parseGamepadMappings(saved);
    const calls: string[] = [];
    const controls = new GamepadControls(
        (action, pressed, source) => calls.push(`${source}:${action}:${pressed}`),
        () => calls.push("down"),
        () => calls.push("pause"),
        mappings,
    );
    controller.axes = [0, 0, -1];
    press(controller, 2, false);
    controls.poll([controller], true);
    controller.axes[0] = -1;
    controller.axes[1] = -1;
    press(controller, 2);
    controls.poll([controller], true);
    controls.poll([], true);
    assert.deepEqual(calls, [
        "gamepad:0:left:true", "gamepad:0:up:true", "gamepad:0:fire:true",
        "gamepad:0:left:false", "gamepad:0:up:false", "gamepad:0:fire:false",
    ]);
});

test("calibration can retry and requires a full release before confirming", () => {
    const controller = pad();
    const wizard = new GamepadCalibration(controller);
    press(controller, 1);
    assert.equal(wizard.poll(controller), "candidate");
    press(controller, 2);
    wizard.poll(controller);
    assert.equal(wizard.action, "left");
    wizard.retry(controller);
    press(controller, 1, false);
    press(controller, 2, false);
    wizard.poll(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), "candidate");
    controller.axes[0] = -0.3;
    wizard.poll(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), undefined);
    controller.axes[0] = 0;
    wizard.poll(controller);
    controller.axes[0] = -1;
    assert.equal(wizard.poll(controller), "confirmed");
    assert.equal(wizard.action, "right");
});

test("invalid saved mappings cannot activate a controller", () => {
    assert.throws(() => parseGamepadMappings('{"invalid":true}'), /Invalid gamepad mappings/);
    assert.throws(() => parseGamepadMappings('[["pad",{"left":{"type":"button","index":0}}]]'), /Invalid gamepad mapping/);
    assert.throws(() => parseGamepadMappings('[["pad",{"left":{"type":"button","index":0},"right":{"type":"button","index":0},"up":{"type":"button","index":1},"fire":{"type":"button","index":2}}]]'), /Invalid gamepad mapping/);
});

test("reconfiguring a controller releases its active controls", () => {
    const controller = pad();
    controller.mapping = "";
    const calls: string[] = [];
    const controls = new GamepadControls(
        (action, pressed, source) => calls.push(`${source}:${action}:${pressed}`),
        () => {},
        () => {},
    );
    const mapping = {
        left: { type: "button", index: 0 },
        right: { type: "button", index: 1 },
        up: { type: "button", index: 2 },
        fire: { type: "button", index: 3 },
    } as const;
    controls.setMapping(controller.id, mapping);
    press(controller, 0);
    controls.poll([controller], true);
    controls.setMapping(controller.id, mapping);
    assert.deepEqual(calls, ["gamepad:0:left:true", "gamepad:0:left:false"]);
});
