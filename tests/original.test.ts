import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GameEngine, type InputState } from "../src/engine";
import { decodeGlyph, decodeLevel, decodeSprite } from "../src/original";
import { GameRenderer } from "../src/renderer";

const memory = readFileSync("analysis/bomb-runner-relocated-memory-unverified.bin");
const neutral: InputState = { left: false, right: false, up: false, fire: false };

function renderPixels(game: GameEngine, time = 0, attractElapsed = 0): string[] {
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
    new GameRenderer(canvas, memory).draw(game, time, false, [], undefined, attractElapsed);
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

function spriteOverlap(sprite: number, dx: number, dy: number): number {
    const playerMask = decodeSprite(memory, 0, true);
    const actorMask = decodeSprite(memory, sprite - 0x20, sprite !== 0x25);
    let overlap = 0;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const actorX = x - dx;
            const actorY = y - dy;
            if (actorX >= 0 && actorX < 16 && actorY >= 0 && actorY < 16
                && playerMask[y * 16 + x] && actorMask[actorY * 16 + actorX]) overlap++;
        }
    }
    return overlap;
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

test("title and game-over screens alternate with the high-score table", () => {
    const calls: string[] = [];
    const context = {
        fillStyle: "",
        fillRect() {},
        measureText(text: string) { return { width: text.length * 8 }; },
        fillText(text: string) { calls.push(text); },
    };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    const game = new GameEngine(memory);
    const renderer = new GameRenderer(canvas, memory);
    const scores = [{ initials: "ABC", score: 1234 }];
    for (const status of ["title", "gameover"] as const) {
        game.status = status;
        for (const [elapsed, showScores] of [[0, false], [10239, false], [10240, true], [20479, true], [20480, false]] as const) {
            calls.length = 0;
            renderer.draw(game, 0, false, scores, undefined, elapsed);
            assert.equal(calls.includes("01 ABC 0001234"), showScores, `${status} at ${elapsed}ms`);
            assert.equal(calls.includes("BOMB RUNNER"), !showScores, `${status} at ${elapsed}ms`);
            assert.ok(calls.includes(status === "title" ? "PRESS FIRE TO START" : "PRESS FIRE TO PLAY"));
        }
    }

    calls.length = 0;
    renderer.draw(game, 0, false, scores, { initials: ["A", "A", "A"], score: 2000, cursor: 0 }, 0);
    assert.ok(calls.includes("01 ABC 0001234"));
    assert.ok(calls.includes("NEW SCORE 0002000"));
    assert.ok(!calls.includes("PRESS FIRE TO PLAY"));
});

test("high-score entry text and cursor stay within the border over the bombs", () => {
    const fills: { x: number; y: number; width: number; height: number; color: string }[] = [];
    const texts: { text: string; x: number; y: number; backing: typeof fills[number] }[] = [];
    const context = {
        fillStyle: "",
        fillRect(x: number, y: number, width: number, height: number) {
            fills.push({ x, y, width, height, color: this.fillStyle });
        },
        measureText(text: string) { return { width: text.length * 8 }; },
        fillText(text: string, x: number, y: number) {
            texts.push({ text, x, y, backing: fills[fills.length - 1] });
        },
    };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    const game = new GameEngine(memory);
    game.status = "gameover";
    const scores = Array.from({ length: 10 }, () => ({ initials: "ABC", score: Number.MAX_SAFE_INTEGER }));
    new GameRenderer(canvas, memory).draw(game, 0, false, scores, {
        initials: ["A", "B", "C"], score: Number.MAX_SAFE_INTEGER, cursor: 2,
    });

    for (const { text, x, y, backing } of texts.filter(({ x }) => x === 116)) {
        const width = text.length * 8;
        assert.deepEqual(backing, { x: x - width / 2 - 1, y, width: width + 2, height: 8, color: "#000000" }, text);
        assert.ok(backing.x >= 8 && backing.x + backing.width <= 232, text);
        assert.ok(y >= 8 && y + 8 <= 192, text);
    }
    assert.ok(texts.some(({ text }) => text === "LEFT/RIGHT: MOVE"));
    assert.ok(texts.some(({ text }) => text === "FIRE: SAVE"));
    assert.ok(fills.some(({ x, y, width, height, color }) =>
        x === 129 && y === 151 && width === 6 && height === 1 && color === "#edf171"));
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

test("the title overlay does not cover the left border", () => {
    const game = new GameEngine(memory);
    const pixels = renderPixels(game);
    assert.equal(pixels[30 * 320 + 6], "#ffffff");
});

test("title and high-score screens retain the decorative bombs", () => {
    const game = new GameEngine(memory);
    for (const status of ["title", "gameover"] as const) {
        game.status = status;
        for (const elapsed of [0, 10240]) {
            const pixels = renderPixels(game, 0, elapsed);
            for (const [x, y] of [[9, 1], [1, 6], [27, 6], [9, 22], [14, 17]]) {
                for (const [address, dx, dy] of [
                    [0x1caf, 0, 0], [0x1cb7, 1, 0],
                    [0x1cbf, 0, 1], [0x1cc7, 1, 1],
                ]) {
                    assertMulticolorGlyph(pixels, address, x + dx, y + dy, "#813338");
                }
            }
        }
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

test("damaging enemy collisions ignore up to fifteen overlapping pixels", () => {
    for (const [index, sprite, dx, dy, pixels] of [
        [0, 0x27, -9, -12, 1],
        [0, 0x27, -5, -11, 5],
        [0, 0x27, -8, -11, 6],
        [0, 0x27, -7, -8, 15],
        [0, 0x27, -6, -8, 16],
        [1, 0x2c, -9, -14, 1],
        [1, 0x2c, -5, -14, 5],
        [1, 0x2c, -4, -14, 6],
        [1, 0x2c, -11, -6, 15],
        [1, 0x2c, -6, -11, 16],
    ]) {
        assert.equal(spriteOverlap(sprite, dx, dy), pixels);
        const game = new GameEngine(memory);
        game.start();
        for (const actor of game.actors) actor.visible = false;
        const enemy = game.actors[index];
        enemy.visible = true;
        enemy.x = game.player.x + dx;
        enemy.y = game.player.y + dy;
        enemy.delay = 2;
        game.step(neutral);
        assert.equal(game.lives, pixels < 16 ? 3 : 2, `sprite ${sprite.toString(16)}, overlap ${pixels}`);
        assert.deepEqual(game.takeSounds(), pixels < 16 ? [] : ["death"]);
    }
});

test("a one-pixel overlap still collects power and bonus items", () => {
    for (const [index, dx, dy] of [[5, -6, -14], [6, -5, -14]]) {
        const game = new GameEngine(memory);
        game.start();
        for (const actor of game.actors) actor.visible = false;
        const item = game.actors[index];
        assert.equal(spriteOverlap(item.sprite, dx, dy), 1);
        item.visible = true;
        item.x = game.player.x + dx;
        item.y = game.player.y + dy;
        item.delay = 2;
        game.step(neutral);
        assert.equal(item.visible, false);
        assert.deepEqual(game.takeSounds(), ["power"]);
    }
});

test("a one-pixel overlap still eats a frightened enemy", () => {
    const game = new GameEngine(memory);
    game.start();
    for (const actor of game.actors) actor.visible = false;
    const power = game.actors[5];
    power.visible = true;
    power.x = game.player.x;
    power.y = game.player.y;
    power.delay = 2;
    game.step(neutral);
    game.takeSounds();
    const eagle = game.actors[0];
    assert.equal(spriteOverlap(0x2b, -5, -12), 1);
    eagle.visible = true;
    eagle.x = game.player.x - 5;
    eagle.y = game.player.y - 12;
    game.step(neutral);
    assert.equal(game.lives, 3);
    assert.equal(eagle.visible, false);
    assert.equal(game.score, 400);
    assert.deepEqual(game.takeSounds(), ["eat"]);
});

test("a newly spawned skull sprite is harmless until it becomes a robot", () => {
    const game = new GameEngine(memory);
    game.start();
    for (const actor of game.actors) actor.visible = false;
    const robot = game.actors[1];
    robot.visible = true;
    robot.x = game.player.x;
    robot.y = game.player.y;
    robot.sprite = 0x31;
    robot.skullTimer = 50;
    robot.delay = 3;

    game.step(neutral);
    assert.equal(game.lives, 3);
    assert.deepEqual(game.takeSounds(), []);

    robot.sprite = 0x2c;
    game.step(neutral);
    assert.equal(game.lives, 2);
    assert.deepEqual(game.takeSounds(), ["death"]);
});

test("a spawned ghost remains harmless for 100 robot updates before transforming", () => {
    const game = new GameEngine(memory);
    game.start();
    game.actors[0].delay = 10000;
    const firstRobot = game.actors[1];
    firstRobot.x = 81;
    firstRobot.y = 91;
    firstRobot.direction = 4;
    firstRobot.steps = 0;
    firstRobot.delay = 1;
    game.step(neutral);

    const ghost = game.actors[2];
    assert.equal(ghost.visible, true);
    assert.equal(ghost.sprite, 0x31);
    firstRobot.visible = false;
    ghost.x = game.player.x;
    ghost.y = game.player.y;
    ghost.speed = 1;
    ghost.delay = 1;
    for (let index = 0; index < 99; index++) game.step(neutral);
    assert.equal(ghost.sprite, 0x31);
    assert.equal(game.lives, 3);

    game.step(neutral);
    assert.equal(ghost.sprite, 0x2c);
    assert.equal(game.lives, 2);
    assert.deepEqual(game.takeSounds(), ["death"]);
});

test("surviving robots become harmless ghosts when power expires", () => {
    const game = new GameEngine(memory);
    game.start();
    game.actors[0].delay = 10000;
    const survivor = game.actors[1];
    survivor.x = game.player.x - 60;
    survivor.y = game.player.y - 40;
    survivor.speed = 1;
    survivor.delay = 1;
    const eaten = game.actors[2];
    eaten.visible = true;
    eaten.x = game.player.x;
    eaten.y = game.player.y;
    eaten.delay = 2;
    const power = game.actors[5];
    power.visible = true;
    power.x = game.player.x;
    power.y = game.player.y;
    power.delay = 2;

    game.step(neutral);
    assert.equal(game.frightened, true);
    assert.equal(eaten.visible, false);
    game.takeSounds();
    for (let index = 0; index < 0x0f00 - 1; index++) game.step(neutral);
    assert.equal(game.frightened, true);
    survivor.x = game.player.x;
    survivor.y = game.player.y;
    game.step(neutral);

    assert.equal(game.frightened, false);
    assert.equal(survivor.sprite, 0x31);
    assert.equal(eaten.visible, false);
    assert.equal(game.lives, 3);
    for (let index = 0; index < 99; index++) game.step(neutral);
    assert.equal(survivor.sprite, 0x31);
    assert.equal(game.lives, 3);
    game.step(neutral);
    assert.equal(survivor.sprite, 0x2c);
    assert.equal(game.lives, 2);
    assert.deepEqual(game.takeSounds(), ["death"]);
});

test("a frightened player can eat a newly spawned skull sprite", () => {
    const game = new GameEngine(memory);
    game.start();
    for (const actor of game.actors) actor.visible = false;
    const robot = game.actors[1];
    robot.visible = true;
    robot.x = game.player.x;
    robot.y = game.player.y;
    robot.sprite = 0x31;
    robot.delay = 3;
    const power = game.actors[5];
    power.visible = true;
    power.x = game.player.x;
    power.y = game.player.y;
    power.delay = 3;

    game.step(neutral);
    assert.equal(game.lives, 3);
    assert.equal(game.score, 400);
    assert.equal(robot.visible, false);
    assert.deepEqual(game.takeSounds(), ["power", "eat"]);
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