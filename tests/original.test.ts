import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GameEngine, type InputState } from "../src/engine";
import { decodeGlyph, decodeLevel, decodeSprite } from "../src/original";
import { GameRenderer } from "../src/renderer";

const memory = readFileSync("analysis/bomb-runner-relocated-memory-unverified.bin");
const neutral: InputState = { left: false, right: false, up: false, fire: false };

function renderPixels(game: GameEngine, time = 0): string[] {
    const pixels = Array<string>(320 * 200).fill("#000000");
    const context = {
        fillStyle: "",
        fillRect(x: number, y: number, width: number, height: number) {
            for (let row = Math.max(0, y); row < Math.min(200, y + height); row++) {
                for (let column = Math.max(0, x); column < Math.min(320, x + width); column++) {
                    pixels[row * 320 + column] = this.fillStyle;
                }
            }
        },
        fillText() {},
    };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    new GameRenderer(canvas, memory).draw(game, time, false);
    return pixels;
}

function assertMulticolorGlyph(pixels: string[], address: number, tileX: number, tileY: number, foreground: string): void {
    const palette = ["#000000", "#706deb", "#ffffff", foreground];
    const glyph = decodeGlyph(memory, address);
    for (let row = 0; row < 8; row++) {
        for (let column = 0; column < 8; column++) {
            const value = (glyph[row] >> (6 - 2 * Math.floor(column / 2))) & 3;
            const actual = pixels[(tileY * 8 + row) * 320 + tileX * 8 + column];
            assert.equal(actual, palette[value], `tile ${tileX},${tileY}, pixel ${column},${row}`);
        }
    }
}

test("all original levels retain their 25 bombs", () => {
    for (let index = 0; index < 16; index++) {
        assert.equal(decodeLevel(memory, index).bombs.length, 25);
    }
    assert.equal(decodeLevel(memory, 5).platforms.length, 0);
    assert.equal(decodeLevel(memory, 13).platforms.length, 0);
    const invalid = Uint8Array.from(memory);
    invalid[0x2340] = 0;
    invalid[0x2341] = 0;
    assert.throws(() => decodeLevel(invalid, 0), /pointer/);
});

test("sprite and glyph decoders read the original bytes", () => {
    for (let index = 0; index < 18; index++) {
        const pixels = decodeSprite(memory, index, true);
        assert.equal(pixels.length, 256);
        assert.ok(pixels.every((pixel) => pixel <= 3));
    }
    assert.deepEqual(decodeGlyph(memory, 0x1caf), Uint8Array.from(memory.subarray(0x1caf, 0x1cb7)));
});

test("game labels use the pixel font at native canvas size", () => {
    const calls: { text: string; font: string }[] = [];
    const context = {
        fillStyle: "",
        font: "",
        fillRect() {},
        fillText(text: string) { calls.push({ text, font: this.font }); },
    };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    const game = new GameEngine(memory);
    const renderer = new GameRenderer(canvas, memory);
    renderer.draw(game, 0, false);
    game.start();
    renderer.draw(game, 0, false);
    assert.ok(calls.some((call) => call.text === "PRESS FIRE TO START"));
    assert.ok(calls.some((call) => call.text === "HIGHSCORE"));
    assert.ok(calls.every((call) => call.font === '8px "Press Start 2P"'));
});

test("platforms render the original C64 character pixels", () => {
    const fills: { x: number; y: number; width: number; height: number; color: string }[] = [];
    const context = {
        fillStyle: "",
        fillRect(x: number, y: number, width: number, height: number) {
            fills.push({ x, y, width, height, color: this.fillStyle });
        },
        fillText() {},
    };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    const game = new GameEngine(memory);
    game.start();
    game.collected.fill(true);
    for (const actor of game.actors) actor.visible = false;
    const platform = game.level.platforms[0];
    new GameRenderer(canvas, memory).draw(game, 0, false);

    const rows = new Uint8Array(8);
    for (const fill of fills) {
        const x = fill.x - platform.x * 8;
        const y = fill.y - platform.y * 8;
        if (fill.width === 1 && fill.height === 1 && fill.color === "#edf171" && x >= 0 && x < 8 && y >= 0 && y < 8) {
            rows[y] |= 0x80 >> x;
        }
    }
    assert.deepEqual(rows, Uint8Array.from([0x3f, 0x7f, 0x7e, 0x00, 0xe7, 0xef, 0xcf, 0x00]));
});

test("the border uses all eight original multicolor characters", () => {
    const game = new GameEngine(memory);
    game.start();
    game.collected.fill(true);
    for (const actor of game.actors) actor.visible = false;
    const pixels = renderPixels(game);
    for (const [tileX, tileY, code] of [
        [0, 0, 0xa5], [1, 0, 0xa4], [29, 0, 0xa6],
        [0, 1, 0xa1], [29, 1, 0xa2],
        [0, 24, 0xa7], [1, 24, 0xa3], [29, 24, 0xa8],
    ]) {
        assertMulticolorGlyph(pixels, 0x1cd7 + (code - 0xa0) * 8, tileX, tileY, "#2e2c9b");
    }
});

test("bombs use original multicolor pixels in normal and flashing states", () => {
    const game = new GameEngine(memory);
    game.start();
    for (const actor of game.actors) actor.visible = false;
    const bomb = game.level.bombs[0];
    const quadrants = [
        [0x1caf, 0, 0], [0x1cb7, 1, 0],
        [0x1cbf, 0, 1], [0x1cc7, 1, 1],
    ];
    const normal = renderPixels(game);
    for (const [address, offsetX, offsetY] of quadrants) {
        assertMulticolorGlyph(normal, address, bomb.x + offsetX, bomb.y + offsetY, "#813338");
    }

    game.collected[1] = true;
    game.flashingBomb = 0;
    const flashing = renderPixels(game);
    for (const [address, offsetX, offsetY] of quadrants) {
        assertMulticolorGlyph(flashing, address, bomb.x + offsetX, bomb.y + offsetY, "#8e3c97");
    }
});

test("left movement matches the first 18 updates captured in VICE", () => {
    const game = new GameEngine(memory);
    game.start();
    const actual: number[] = [];
    for (let index = 0; index < 18; index++) {
        actual.push(game.player.x);
        game.step({ ...neutral, left: true });
    }
    assert.deepEqual(actual, [136, 136, 136, 136, 136, 136, 135, 135, 135, 135, 135, 135, 134, 134, 134, 134, 134, 134]);
});

test("an initial jump matches 80 updates captured in VICE", () => {
    const game = new GameEngine(memory);
    game.start();
    for (let index = 0; index < 4; index++) game.step(neutral);
    const actual: number[] = [];
    for (let index = 0; index < 80; index++) {
        game.step({ ...neutral, fire: index === 0 });
        actual.push(game.player.y);
    }
    const expected = Array.from({ length: 80 }, (_, index) => index < 5 ? 226 : 225 - Math.floor((index - 5) / 3));
    assert.deepEqual(actual, expected);
});

test("the first robot's descent matches 30 updates captured in VICE", () => {
    const game = new GameEngine(memory);
    game.start();
    const actual: number[] = [];
    for (let index = 0; index < 30; index++) {
        game.step(neutral);
        actual.push(game.actors[1].y);
    }
    const expected = Array.from({ length: 30 }, (_, index) => 59 + Math.floor(index / 8));
    assert.deepEqual(actual, expected);
    assert.equal(game.actors[1].x, 0x40);
});

test("the first robot's landing matches a controlled VICE trace", () => {
    const game = new GameEngine(memory);
    game.start();
    const actual: number[][] = [];
    for (let index = 0; index <= 168; index++) {
        game.step(neutral);
        if (index >= 128 && (index - 128) % 4 === 0) {
            const robot = game.actors[1];
            actual.push([robot.x, robot.y, robot.direction, robot.sprite]);
        }
    }
    const expected = [64, 64, 63, 63, 62, 62, 61, 61, 60, 60, 59]
        .map((x) => [x, 74, 4, 0x2c]);
    assert.deepEqual(actual, expected);
});

test("a ball scales its distance before chasing the player", () => {
    const game = new GameEngine(memory);
    game.start();
    const ball = game.actors[1];
    ball.kind = "ball";
    ball.sprite = 0x29;
    ball.x = game.player.x;
    ball.y = 90;
    ball.delay = 1;
    ball.wandering = false;
    game.step(neutral);
    assert.equal(ball.y, 92);
});

test("sprite collisions reduce lives and preserve collected bombs", () => {
    const game = new GameEngine(memory);
    game.start();
    game.collected[0] = true;
    const eagle = game.actors[0];
    eagle.x = game.player.x;
    eagle.y = game.player.y;
    eagle.delay = 2;
    game.step(neutral);
    assert.equal(game.lives, 2);
    assert.deepEqual(game.takeSounds(), ["death"]);
    assert.deepEqual(game.takeSounds(), []);
    assert.equal(game.collected[0], true);
    assert.equal(game.status, "playing");
    for (let index = 0; index < Math.round(144 * 440 / 50); index++) game.step(neutral);
    assert.equal(game.player.x, 0x88);
    assert.equal(game.player.y, 0xe2);
    assert.equal(game.collected[0], true);
});

test("a power ball makes enemy collisions score instead of costing a life", () => {
    const game = new GameEngine(memory);
    game.start();
    const power = game.actors.find((actor) => actor.kind === "power")!;
    power.visible = true;
    power.x = game.player.x;
    power.y = game.player.y;
    power.delay = 2;
    game.step(neutral);
    assert.equal(game.frightened, true);
    assert.equal(power.visible, false);
    assert.deepEqual(game.takeSounds(), ["power"]);
    const eagle = game.actors[0];
    eagle.x = game.player.x;
    eagle.y = game.player.y;
    game.step(neutral);
    assert.equal(game.lives, 3);
    assert.equal(game.score, 400);
    assert.deepEqual(game.takeSounds(), ["eat"]);
});

test("the first bomb scores zero and the next flashing bomb scores 100", () => {
    const game = new GameEngine(memory);
    game.start();
    game.player.x = 24 + 5 * 8;
    game.player.y = 50 + 22 * 8;
    game.step(neutral);
    assert.equal(game.score, 0);
    assert.deepEqual(game.takeSounds(), ["collect"]);
    assert.equal(game.flashingBomb, 22);
    game.player.x = 24 + 7 * 8;
    game.step(neutral);
    assert.equal(game.score, 100);
    assert.equal(game.flashingBomb, 23);
});

test("finishing a level applies the original flashing-bomb bonus and resets the multiplier", () => {
    const game = new GameEngine(memory);
    game.start();
    game.collected.fill(true);
    game.collected[24] = false;
    game.flashingBomb = 24;
    game.consecutiveFlashing = 23;
    game.multiplier = 3;
    game.player.x = 24 + game.level.bombs[24].x * 8;
    game.player.y = 50 + game.level.bombs[24].y * 8;
    game.step(neutral);
    assert.equal(game.levelIndex, 0);
    assert.deepEqual(game.takeSounds(), ["level"]);
    for (let index = 0; index < Math.round(180 * 440 / 50); index++) game.step(neutral);
    assert.equal(game.levelIndex, 1);
    assert.equal(game.multiplier, 1);
    assert.equal(game.score, 50300);
    assert.equal(game.collected.filter(Boolean).length, 0);
});