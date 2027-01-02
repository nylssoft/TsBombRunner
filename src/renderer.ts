import type { GameEngine } from "./engine";
import { HIGH_SCORE_LIMIT, type HighScoreDraft, type HighScoreEntry } from "./highscores";
import { decodeGlyph, decodeSprite, type Point } from "./original";

const COLORS = [
    "#000000", "#ffffff", "#813338", "#75cec8", "#8e3c97", "#56ac4d", "#2e2c9b", "#edf171",
    "#8e5029", "#553800", "#c46c71", "#4a4a4a", "#7b7b7b", "#a9ff9f", "#706deb", "#b2b2b2",
];

const ATTRACT_SCREEN_DURATION = 10240;

export class GameRenderer {
    private readonly context: CanvasRenderingContext2D;
    private readonly sprites: Uint8Array[];
    private readonly bombGlyphs: Uint8Array[];
    private readonly platformGlyph: Uint8Array;
    private readonly borderGlyphs: Uint8Array[];
    private readonly lifeGlyph: Uint8Array;
    private readonly titleBombs: Point[];

    constructor(canvas: HTMLCanvasElement, memory: Uint8Array) {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The game canvas could not be initialized.");
        this.context = context;
        context.imageSmoothingEnabled = false;
        this.sprites = Array.from({ length: 18 }, (_, index) => decodeSprite(memory, index, index !== 5));
        this.bombGlyphs = [0x1caf, 0x1cb7, 0x1cbf, 0x1cc7].map((address) => decodeGlyph(memory, address));
        this.platformGlyph = decodeGlyph(memory, 0x1cd7);
        this.borderGlyphs = Array.from({ length: 8 }, (_, index) => decodeGlyph(memory, 0x1cdf + index * 8));
        this.lifeGlyph = decodeGlyph(memory, 0x1ccf);
        this.titleBombs = [];
        let cursor = 0x231b;
        while (memory[cursor] !== 0xff && cursor + 2 < 0x2340) {
            const count = memory[cursor++];
            const x = memory[cursor++];
            const y = memory[cursor++];
            for (let index = 0; index < (count & 0x7f); index++) {
                this.titleBombs.push({ x: x + ((count & 0x80) ? 0 : index * 2), y: y + ((count & 0x80) ? index * 2 : 0) });
            }
        }
    }

    private glyph(glyph: Uint8Array, x: number, y: number, color: string): void {
        this.context.fillStyle = color;
        for (let row = 0; row < 8; row++) {
            for (let column = 0; column < 8; column++) {
                if (glyph[row] & (0x80 >> column)) this.context.fillRect(x + column, y + row, 1, 1);
            }
        }
    }

    private multicolorGlyph(glyph: Uint8Array, x: number, y: number, foreground: number): void {
        const palette = [COLORS[0], COLORS[14], COLORS[1], COLORS[foreground]];
        for (let row = 0; row < 8; row++) {
            for (let column = 0; column < 4; column++) {
                const pixel = (glyph[row] >> (6 - column * 2)) & 3;
                if (pixel !== 0) {
                    this.context.fillStyle = palette[pixel];
                    this.context.fillRect(x + column * 2, y + row, 2, 1);
                }
            }
        }
    }

    private sprite(sprite: number, x: number, y: number, color: number): void {
        const pixels = this.sprites[sprite - 0x20];
        if (!pixels) return;
        const palette = ["", COLORS[1], COLORS[color], COLORS[9]];
        for (let row = 0; row < 16; row++) {
            for (let column = 0; column < 16; column++) {
                const pixel = pixels[row * 16 + column];
                if (pixel !== 0) {
                    this.context.fillStyle = palette[pixel];
                    this.context.fillRect(x + column, y + row, 1, 1);
                }
            }
        }
    }

    private bomb(bomb: Point, color: number): void {
        this.multicolorGlyph(this.bombGlyphs[0], bomb.x * 8, bomb.y * 8, color);
        this.multicolorGlyph(this.bombGlyphs[1], (bomb.x + 1) * 8, bomb.y * 8, color);
        this.multicolorGlyph(this.bombGlyphs[2], bomb.x * 8, (bomb.y + 1) * 8, color);
        this.multicolorGlyph(this.bombGlyphs[3], (bomb.x + 1) * 8, (bomb.y + 1) * 8, color);
    }

    private text(text: string, x: number, y: number, color = COLORS[1], opaque = false): void {
        this.context.font = '8px "Press Start 2P"';
        this.context.textAlign = "center";
        this.context.textBaseline = "top";
        if (opaque) {
            const width = this.context.measureText(text).width;
            this.context.fillStyle = COLORS[0];
            this.context.fillRect(x - width / 2 - 1, y, width + 2, 8);
        }
        this.context.fillStyle = color;
        this.context.fillText(text, x, y);
    }

    draw(
        game: GameEngine,
        time: number,
        paused: boolean,
        highScores: readonly HighScoreEntry[] = [],
        draft?: HighScoreDraft,
        attractElapsed = 0,
    ): void {
        const ctx = this.context;
        ctx.fillStyle = COLORS[0];
        ctx.fillRect(0, 0, 320, 200);
        for (let column = 1; column < 29; column++) {
            this.multicolorGlyph(this.borderGlyphs[3], column * 8, 0, 6);
            this.multicolorGlyph(this.borderGlyphs[2], column * 8, 192, 6);
        }
        for (let row = 1; row < 24; row++) {
            this.multicolorGlyph(this.borderGlyphs[0], 0, row * 8, 6);
            this.multicolorGlyph(this.borderGlyphs[1], 232, row * 8, 6);
        }
        this.multicolorGlyph(this.borderGlyphs[4], 0, 0, 6);
        this.multicolorGlyph(this.borderGlyphs[5], 232, 0, 6);
        this.multicolorGlyph(this.borderGlyphs[6], 0, 192, 6);
        this.multicolorGlyph(this.borderGlyphs[7], 232, 192, 6);

        if (game.status === "playing") {
            for (const platform of game.level.platforms) {
                this.glyph(this.platformGlyph, platform.x * 8, platform.y * 8, COLORS[7]);
            }
            const hasCollectedBomb = game.collected.some(Boolean);
            for (let index = 0; index < game.level.bombs.length; index++) {
                if (game.collected[index]) continue;
                const bomb = game.level.bombs[index];
                const flashing = hasCollectedBomb && index === game.flashingBomb && Math.floor(time / 140) % 2 === 0;
                this.bomb(bomb, flashing ? 4 : 2);
            }
            for (const actor of [...game.actors].reverse()) {
                const frightened = game.frightened && actor.kind !== "power" && actor.kind !== "bonus";
                if (actor.visible) this.sprite(frightened ? 0x2b : actor.sprite, actor.x - 24, actor.y - 50, frightened ? 7 : actor.color);
            }
            this.sprite(game.player.sprite, game.player.x - 24, game.player.y - 50, 10);
        } else {
            for (const bomb of this.titleBombs) this.bomb(bomb, 2);
            if (draft || Math.floor(attractElapsed / ATTRACT_SCREEN_DURATION) % 2 === 1) {
                this.text("HIGH SCORES", 116, 25, COLORS[7], !!draft);
                if (highScores.length === 0) {
                    this.text("NO SCORES YET", 116, 82, COLORS[1], !!draft);
                } else {
                    for (const [index, entry] of highScores.slice(0, HIGH_SCORE_LIMIT).entries()) {
                        this.text(
                            `${String(index + 1).padStart(2, "0")} ${entry.initials} ${String(entry.score).padStart(7, "0")}`,
                            116,
                            43 + index * 8,
                            COLORS[1],
                            !!draft,
                        );
                    }
                }
            } else {
                if (game.status === "gameover") this.text("GAME OVER", 116, 25);
                this.text("BOMB RUNNER", 116, 65);
                this.text("COPYRIGHT  1986-2027", 116, 85);
            }
            if (draft) {
                const initials = draft.initials.join(" ");
                this.text(`NEW SCORE ${String(draft.score).padStart(7, "0")}`, 116, 129, COLORS[7], true);
                this.text(initials, 116, 141, COLORS[7], true);
                const initialsLeft = 116 - ctx.measureText(initials).width / 2;
                const cursorOffset = ctx.measureText(draft.initials.slice(0, draft.cursor).join(" ") + (draft.cursor ? " " : "")).width;
                ctx.fillStyle = COLORS[0];
                ctx.fillRect(initialsLeft - 1, 150, ctx.measureText(initials).width + 2, 2);
                ctx.fillStyle = COLORS[7];
                ctx.fillRect(initialsLeft + cursorOffset + 1, 151, ctx.measureText(draft.initials[draft.cursor]).width - 2, 1);
                this.text("UP/DOWN: LETTER", 116, 157, COLORS[1], true);
                this.text("LEFT/RIGHT: MOVE", 116, 167, COLORS[1], true);
                this.text("FIRE: SAVE", 116, 177, COLORS[1], true);
            } else {
                this.text(
                    game.status === "title" ? "PRESS FIRE TO START" : "PRESS FIRE TO PLAY",
                    116,
                    158,
                    COLORS[7],
                );
            }
        }

        this.text("LEVEL " + String(game.levelIndex + 1).padStart(2, "0"), 280, 0, COLORS[7]);
        this.text("BONUS", 280, 34, COLORS[3]);
        this.text(`${game.multiplier} X`, 280, 48, COLORS[3]);
        this.text("SCORE", 280, 80);
        this.text(String(game.score).padStart(7, "0"), 280, 96);
        for (let index = 0; index < Math.min(game.lives, 6); index++) {
            this.glyph(this.lifeGlyph, 264 + index * 8, 136, COLORS[3]);
        }
        this.text("HIGHSCORE", 280, 162);
        this.text(String(game.highScore).padStart(7, "0"), 280, 178);
        if (paused) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
            ctx.fillRect(48, 88, 144, 24);
            this.text("PAUSED", 120, 96);
        }
    }
}