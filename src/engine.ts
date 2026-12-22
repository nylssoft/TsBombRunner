import { decodeLevel, decodeSprite, type Level, type Point } from "./original";

const MIN_DAMAGING_OVERLAP = 16;
const ROBOT_GHOST_UPDATES = 100;

export interface InputState {
    left: boolean;
    right: boolean;
    up: boolean;
    fire: boolean;
}

export interface Player {
    x: number;
    y: number;
    sprite: number;
}

export type GameSound = "collect" | "eat" | "power" | "hover" | "death" | "level";

export interface Actor {
    x: number;
    y: number;
    sprite: number;
    color: number;
    visible: boolean;
    kind: "eagle" | "robot" | "witch" | "ufo" | "ball" | "power" | "bonus";
    direction: number;
    delay: number;
    speed: number;
    timer: number;
    steps: number;
    type: number;
    skullTimer: number;
    wandering: boolean;
    animationDelay: number;
}

export class GameEngine {
    readonly memory: Uint8Array;
    levelIndex = 0;
    level: Level;
    player: Player = { x: 0x88, y: 0xe2, sprite: 0x20 };
    actors: Actor[] = [];
    collected: boolean[] = [];
    flashingBomb = 0;
    score = 0;
    highScore = 0;
    lives = 3;
    multiplier = 1;
    consecutiveFlashing = 0;
    status: "title" | "playing" | "gameover" = "title";
    private horizontalDelay = 5;
    private animationDelay = 5;
    private verticalDelay = 5;
    private verticalState: "ground" | "rising" | "falling" = "ground";
    private verticalDistance = 0;
    private verticalFastDelay = 2;
    private fireDelay = 5;
    private fireHeld = false;
    private timerValue = 0xff;
    private powerAt = 0;
    private bonusAt = 0;
    private bonusInterval = 0;
    private extraLifePending = false;
    private frightenedTicks = 0;
    private respawnDelay = 0;
    private levelDelay = 0;
    private readonly spriteMasks: Uint8Array[];
    private blockedDirection = 0;
    private sounds: GameSound[] = [];

    get frightened(): boolean {
        return this.frightenedTicks > 0;
    }

    constructor(memory: Uint8Array) {
        this.memory = memory;
        this.spriteMasks = Array.from({ length: 18 }, (_, index) => decodeSprite(memory, index, index !== 5));
        this.level = decodeLevel(memory, 0);
        this.resetLevel();
    }

    start(): void {
        this.levelIndex = 0;
        this.score = 0;
        this.lives = 3;
        this.multiplier = 1;
        this.extraLifePending = false;
        this.sounds = [];
        this.status = "playing";
        this.resetLevel();
    }

    private resetLevel(): void {
        this.level = decodeLevel(this.memory, this.levelIndex);
        this.collected = this.level.bombs.map(() => false);
        this.flashingBomb = 0;
        this.consecutiveFlashing = 0;
        this.player = { x: 0x88, y: 0xe2, sprite: 0x20 };
        this.horizontalDelay = 5;
        this.animationDelay = 5;
        this.verticalDelay = 5;
        this.verticalState = "ground";
        this.verticalDistance = 0;
        this.verticalFastDelay = 2;
        this.fireDelay = 5;
        this.fireHeld = true;
        this.frightenedTicks = 0;
        this.respawnDelay = 0;
        this.levelDelay = 0;
        this.powerAt = 10 + this.random(14);
        this.bonusInterval = 5 + this.random(7);
        this.bonusAt = this.bonusInterval;
        this.actors = [
            { x: this.level.header[0], y: this.level.header[1], sprite: 0x27, color: 8, visible: true, kind: "eagle", direction: 0, delay: 1, speed: this.level.header[19], timer: 1, steps: 0, type: 0, skullTimer: 0, wandering: false, animationDelay: 4 },
            ...Array.from({ length: 4 }, (_, index): Actor => ({
                x: this.level.header[2 + index * 2], y: this.level.header[3 + index * 2],
                sprite: 0x2c, color: 12, visible: index === 0, kind: "robot",
                direction: 2, delay: 1, speed: this.level.header[14] || 7,
                timer: 0, steps: 4, type: this.level.header[10 + index], skullTimer: 0, wandering: false, animationDelay: 4,
            })),
            { x: 0, y: 0, sprite: 0x25, color: 7, visible: false, kind: "power", direction: 6, delay: 1, speed: 7, timer: 0, steps: 0, type: 0, skullTimer: 0, wandering: false, animationDelay: 4 },
            { x: 0, y: 0, sprite: 0x26, color: 3, visible: false, kind: "bonus", direction: 2, delay: 1, speed: 7, timer: 0, steps: 0, type: 0, skullTimer: 0, wandering: false, animationDelay: 4 },
        ];
    }

    private solid(column: number, row: number): boolean {
        if (column <= 0 || column >= 29 || row <= 0 || row >= 24) {
            return true;
        }
        return this.level.platforms.some((point) => point.x === column && point.y === row);
    }

    private canMove(direction: "left" | "right" | "up" | "down", position: Point = this.player): boolean {
        const x = (position.x - 24) & 0xff;
        const y = (position.y - 50) & 0xff;
        const column = x >> 3;
        const row = y >> 3;
        if (direction === "left" || direction === "right") {
            if ((x & 7) !== 0) return true;
            const target = direction === "left" ? column - 1 : column + 2;
            return !this.solid(target, row) && !this.solid(target, row + 1)
                && ((y & 7) === 0 || !this.solid(target, row + 2));
        }
        if ((y & 7) !== 0) return true;
        const target = direction === "up" ? row - 1 : row + 2;
        return !this.solid(column, target) && !this.solid(column + 1, target)
            && ((x & 7) === 0 || !this.solid(column + 2, target));
    }

    private triggerFire(input: InputState): boolean {
        this.fireDelay--;
        if (this.fireDelay === 0) {
            this.fireDelay = 5;
            if (!this.fireHeld && input.fire) {
                this.fireHeld = true;
                return true;
            }
        }
        if (!input.fire) this.fireHeld = false;
        return false;
    }

    private updateVertical(input: InputState, fired: boolean): void {
        if (fired) {
            if (this.verticalState === "ground") {
                this.verticalState = "rising";
                this.verticalDistance = input.up ? 0xb4 : 0x78;
                this.verticalFastDelay = input.up ? 1 : 2;
            } else if (this.verticalState === "rising") {
                this.beginFalling();
            }
        }

        if (this.verticalState === "ground") return;
        if (this.verticalState === "falling" && fired) {
            this.verticalDelay = 0x28;
            this.sounds.push("hover");
            return;
        }
        if (this.verticalDelay > 0) {
            this.verticalDelay--;
            return;
        }
        if (this.verticalState === "rising") {
            if (!this.canMove("up")) {
                this.beginFalling();
                return;
            }
            this.player.y--;
            this.verticalDistance--;
        } else {
            if (!this.canMove("down")) {
                this.verticalState = "ground";
                return;
            }
            this.player.y++;
            this.verticalDistance++;
        }
        const thresholds = [0x41, 0x1e, 0x0f, 0x05];
        const delays = [3, 5, 7, 15];
        let index = 3;
        while (index >= 0 && thresholds[index] < this.verticalDistance) index--;
        if (this.verticalState === "rising" && index === 3) {
            this.beginFalling();
            return;
        }
        this.verticalDelay = index < 0 ? this.verticalFastDelay : delays[index];
    }

    private beginFalling(): void {
        this.verticalState = "falling";
        this.verticalDistance = 0;
        this.verticalDelay = 0x28;
        this.verticalFastDelay = 2;
    }

    private updateHorizontal(input: InputState): void {
        if (!input.left && !input.right) {
            this.player.sprite = 0x20;
            return;
        }
        if (this.horizontalDelay > 0) {
            this.horizontalDelay--;
            return;
        }
        this.horizontalDelay = 5;
        const direction = input.left ? "left" : "right";
        if (this.verticalState !== "ground" || this.player.sprite === 0x20
            || (direction === "left" ? this.player.sprite >= 0x23 : this.player.sprite < 0x23)) {
            this.player.sprite = direction === "left" ? 0x21 : 0x23;
        } else {
            this.animationDelay--;
            if (this.animationDelay === 0) {
                this.animationDelay = 5;
                this.player.sprite ^= direction === "left" ? 3 : 7;
            }
        }
        if (this.canMove(direction)) this.player.x += direction === "left" ? -1 : 1;
    }

    private collectBomb(): void {
        const column = ((this.player.x - 24) & 0xff) >> 3;
        const row = ((this.player.y - 50) & 0xff) >> 3;
        const bombIndex = this.level.bombs.findIndex((bomb: Point, index: number) =>
            !this.collected[index] && bomb.y === row && (bomb.x === column || bomb.x === column + 1));
        if (bombIndex < 0) return;

        const collectedCount = this.collected.filter(Boolean).length;
        if (collectedCount === 0) this.flashingBomb = bombIndex;
        const flashing = bombIndex === this.flashingBomb;
        this.collected[bombIndex] = true;
        if (collectedCount > 0) this.addScore((flashing ? 100 : 50) * this.multiplier);
        if (flashing && collectedCount > 0) this.consecutiveFlashing++;

        if (collectedCount === 24) {
            if (this.consecutiveFlashing >= 21) {
                this.addScore((this.memory[0x1be5 + Math.min(this.consecutiveFlashing - 21, 3)] || 0) * 10000);
            }
            this.sounds.push("level");
            this.levelDelay = Math.round(180 * 440 / 50);
            return;
        }
        this.sounds.push("collect");
        const total = collectedCount + 1;
        if (total === this.powerAt) this.spawnBonus("power");
        if (total === this.bonusAt) {
            this.bonusAt += this.bonusInterval;
            this.spawnBonus("bonus");
        }
        if (flashing) {
            do {
                this.flashingBomb = (this.flashingBomb + 1) % 25;
            } while (this.collected[this.flashingBomb]);
        }
    }

    private random(limit: number): number {
        return this.timerValue % limit;
    }

    private addScore(points: number): void {
        const before = Math.floor(this.score / 100000);
        this.score += points;
        this.highScore = Math.max(this.highScore, this.score);
        if (Math.floor(this.score / 100000) > before) this.extraLifePending = true;
    }

    private moveActor(actor: Actor, direction: number): boolean {
        const moves = [
            { mask: 1, name: "up", dx: 0, dy: -1 },
            { mask: 2, name: "down", dx: 0, dy: 1 },
            { mask: 4, name: "left", dx: -1, dy: 0 },
            { mask: 8, name: "right", dx: 1, dy: 0 },
        ] as const;
        for (const move of moves) {
            if ((direction & move.mask) === 0) continue;
            if (!this.canMove(move.name, actor)) {
                this.blockedDirection = move.mask;
                return false;
            }
            actor.x += move.dx;
            actor.y += move.dy;
        }
        return true;
    }

    private spawnRobot(): void {
        const actor = this.actors.slice(1, 5).find((candidate) => !candidate.visible);
        if (!actor) return;
        actor.visible = true;
        actor.kind = "robot";
        actor.direction = 2;
        actor.steps = 4;
        this.beginRobotMaterialization(actor);
    }

    private beginRobotMaterialization(actor: Actor): void {
        actor.sprite = 0x31;
        actor.color = 7;
        actor.skullTimer = ROBOT_GHOST_UPDATES;
    }

    private transformRobot(actor: Actor): void {
        const type = (actor.type >> 4) & 3;
        const kinds = ["robot", "witch", "ufo", "ball"] as const;
        actor.kind = kinds[type];
        actor.sprite = this.memory[0x1c8a + type];
        actor.color = this.memory[0x1c8e + type];
        actor.direction = this.memory[0x1c91 + type];
        const index = this.actors.indexOf(actor) - 1;
        actor.speed = this.level.header[15 + index] || 7;
        actor.timer = this.timerValue;
        actor.wandering = false;
        actor.animationDelay = 4;
    }

    private updateRobot(actor: Actor): void {
        if (actor.skullTimer > 0) {
            actor.skullTimer--;
            if (actor.skullTimer === 0) {
                actor.sprite = 0x2c;
                actor.color = 12;
            }
            return;
        }
        if (actor.direction === 2) {
            if (this.moveActor(actor, 2)) return;
            actor.direction = this.memory[0x1c78 + (this.timerValue & 1)];
            if ((((actor.y - 50) & 0xff) >> 3) === 0x16) {
                this.spawnRobot();
                this.transformRobot(actor);
            }
            return;
        }

        const moved = this.moveActor(actor, actor.direction);
        if (!moved || this.canMove("down", actor)) {
            if (!moved || actor.steps > 0) {
                if (actor.steps > 0) actor.steps--;
                actor.direction ^= 0x0c;
            } else {
                actor.direction = 2;
                actor.steps = 4;
                this.spawnRobot();
            }
        }
        const animation = (actor.direction >> 2) & 3;
        if (animation) actor.sprite = 0x2b + animation;
    }

    private updateEagle(actor: Actor): void {
        actor.timer--;
        if (actor.timer <= 0) {
            const horizontal = actor.x >= this.player.x ? 4 : 8;
            const vertical = actor.y >= this.player.y ? 1 : 2;
            actor.direction = (this.timerValue & 1) ? horizontal : vertical;
            actor.steps = (this.timerValue & 1) ? vertical : horizontal;
            actor.timer = 50 + this.random(100);
        }
        if (!this.moveActor(actor, actor.direction)) {
            if (this.moveActor(actor, actor.steps)) {
                actor.direction = actor.steps;
            } else {
                const directions = [1, 2, 4, 8];
                for (let attempt = 0; attempt < directions.length; attempt++) {
                    const direction = directions[(this.timerValue + attempt) & 3];
                    if (this.moveActor(actor, direction)) {
                        actor.direction = direction;
                        break;
                    }
                }
            }
        }
        const animation = (actor.direction >> 2) & 3;
        if (animation) actor.sprite = 0x26 + animation;
    }

    private updateTransformedActor(actor: Actor): void {
        if (actor.kind === "ufo") {
            this.updateBouncingActor(actor);
            return;
        }

        if (actor.kind === "witch") {
            actor.animationDelay--;
            if (actor.animationDelay === 0) {
                actor.animationDelay = 4;
                actor.sprite ^= 1;
            }
            actor.timer--;
            if (actor.timer <= 0) {
                actor.timer = this.timerValue || 256;
                actor.wandering = !actor.wandering;
            }
            if (actor.wandering) this.updateBouncingActor(actor);
            else if (!this.moveTowardPlayer(actor)) {
                actor.wandering = true;
                actor.timer = this.timerValue || 256;
            }
            return;
        }

        if (!actor.wandering) {
            actor.sprite = actor.x >= this.player.x ? 0x29 : 0x2a;
            if (!this.moveTowardPlayer(actor)) {
                actor.wandering = true;
                actor.timer = this.timerValue || 256;
                const horizontal = actor.x >= this.player.x ? 4 : 8;
                const vertical = actor.y >= this.player.y ? 1 : 2;
                actor.direction = this.canMove(horizontal === 4 ? "left" : "right", actor) ? horizontal : vertical;
            }
        } else {
            actor.timer--;
            if (actor.timer <= 0 || !this.moveActor(actor, actor.direction)) actor.wandering = false;
        }
    }

    private moveTowardPlayer(actor: Actor): boolean {
        let horizontal = Math.abs(this.player.x - actor.x);
        let vertical = Math.abs(this.player.y - actor.y);
        while (horizontal >= 3 || vertical >= 3) {
            horizontal >>= 1;
            vertical >>= 1;
        }
        let moved = false;
        const horizontalDirection = actor.x >= this.player.x ? 4 : 8;
        const verticalDirection = actor.y >= this.player.y ? 1 : 2;
        for (let index = 0; index < horizontal; index++) {
            if (!this.moveActor(actor, horizontalDirection)) break;
            moved = true;
        }
        for (let index = 0; index < vertical; index++) {
            if (!this.moveActor(actor, verticalDirection)) break;
            moved = true;
        }
        return moved;
    }

    private spawnBonus(kind: "power" | "bonus"): void {
        const actor = this.actors.find((candidate) => candidate.kind === kind);
        if (!actor || actor.visible) return;
        actor.x = 0x28 + this.random(0xc3);
        actor.y = 0x3a;
        actor.direction = kind === "power" ? ((this.timerValue & 1) ? 6 : 10) : 2;
        actor.color = kind === "bonus" && this.extraLifePending ? 2 : kind === "bonus" ? 3 : 7;
        actor.delay = 1;
        actor.visible = true;
    }

    private updateBonus(actor: Actor): void {
        if (actor.kind === "power") {
            this.updateBouncingActor(actor);
        } else if (actor.direction === 2) {
            if (!this.moveActor(actor, 2)) actor.direction = (this.timerValue & 1) ? 4 : 8;
        } else {
            if (!this.moveActor(actor, actor.direction)) actor.direction ^= 0x0c;
            if (this.canMove("down", actor)) actor.direction = 2;
        }
    }

    private updateBouncingActor(actor: Actor): void {
        if (this.moveActor(actor, actor.direction)) return;
        const reflected = actor.direction ^ (this.blockedDirection <= 2 ? 0x03 : 0x0c);
        if (this.moveActor(actor, reflected)) {
            actor.direction = reflected;
        } else if (!this.moveActor(actor, reflected & 0x03)) {
            this.moveActor(actor, reflected & 0x0c);
        }
    }

    private overlaps(actor: Actor, minPixels: number): boolean {
        const playerPixels = this.spriteMasks[this.player.sprite - 0x20];
        const frightened = this.frightened && actor.kind !== "power" && actor.kind !== "bonus";
        const actorPixels = this.spriteMasks[(frightened ? 0x2b : actor.sprite) - 0x20];
        if (!playerPixels || !actorPixels || Math.abs(actor.x - this.player.x) >= 16 || Math.abs(actor.y - this.player.y) >= 16) return false;
        const startX = Math.max(actor.x, this.player.x);
        const startY = Math.max(actor.y, this.player.y);
        const endX = Math.min(actor.x + 16, this.player.x + 16);
        const endY = Math.min(actor.y + 16, this.player.y + 16);
        let overlap = 0;
        for (let y = startY; y < endY; y++) {
            for (let x = startX; x < endX; x++) {
                if (playerPixels[(y - this.player.y) * 16 + x - this.player.x]
                    && actorPixels[(y - actor.y) * 16 + x - actor.x]
                    && ++overlap >= minPixels) return true;
            }
        }
        return false;
    }

    private checkCollisions(): void {
        const collisionOrder = [this.actors[5], this.actors[6], ...this.actors.slice(0, 5)];
        for (const actor of collisionOrder) {
            if (!actor.visible) continue;
            if (actor.kind === "robot" && actor.sprite === 0x31 && this.frightenedTicks === 0) continue;
            const damaging = !this.frightened && actor.kind !== "power" && actor.kind !== "bonus";
            if (!this.overlaps(actor, damaging ? MIN_DAMAGING_OVERLAP : 1)) continue;
            if (actor.kind === "power") {
                actor.visible = false;
                this.frightenedTicks = 0x0f00;
                this.sounds.push("power");
            } else if (actor.kind === "bonus") {
                actor.visible = false;
                if (this.extraLifePending) {
                    this.lives++;
                    this.extraLifePending = false;
                }
                this.multiplier++;
                this.sounds.push("power");
            } else if (this.frightenedTicks > 0) {
                actor.visible = false;
                const index = this.actors.indexOf(actor);
                actor.x = this.level.header[index * 2];
                actor.y = this.level.header[index * 2 + 1];
                this.addScore(400 * this.multiplier);
                this.sounds.push("eat");
            } else {
                this.lives--;
                this.sounds.push("death");
                this.respawnDelay = Math.round(144 * 440 / 50);
                return;
            }
        }
    }

    private updateActors(): void {
        this.timerValue = (this.timerValue - 2293) & 0xff;
        const updateOrder = [this.actors[5], this.actors[6], this.actors[0], ...this.actors.slice(1, 5).reverse()];
        for (const actor of updateOrder) {
            if (!actor.visible) continue;
            if (this.frightenedTicks > 0 && actor.kind !== "power" && actor.kind !== "bonus") continue;
            actor.delay--;
            if (actor.delay > 0) continue;
            actor.delay = actor.speed;
            if (actor.kind === "robot") this.updateRobot(actor);
            else if (actor.kind === "eagle") this.updateEagle(actor);
            else if (actor.kind === "power" || actor.kind === "bonus") this.updateBonus(actor);
            else this.updateTransformedActor(actor);
        }
        if (this.frightenedTicks > 0) {
            this.frightenedTicks--;
            if (this.frightenedTicks === 0) {
                for (const actor of this.actors.slice(1, 5)) {
                    if (actor.visible && actor.kind === "robot") this.beginRobotMaterialization(actor);
                }
            }
        }
        if (this.frightenedTicks === 0 && !this.actors[0].visible) {
            this.actors[0].visible = true;
            this.actors[0].sprite = 0x27;
            this.actors[0].color = 8;
        }
    }

    takeSounds(): GameSound[] {
        const sounds = this.sounds;
        this.sounds = [];
        return sounds;
    }

    step(input: InputState): void {
        if (this.status !== "playing") return;
        if (this.levelDelay > 0) {
            this.levelDelay--;
            if (this.levelDelay === 0) {
                this.levelIndex = (this.levelIndex + 1) % 16;
                this.multiplier = 1;
                this.resetLevel();
            }
            return;
        }
        if (this.respawnDelay > 0) {
            this.respawnDelay--;
            if (this.respawnDelay === 0) {
                if (this.lives <= 0) {
                    this.status = "gameover";
                } else {
                    const collected = this.collected;
                    const flashingBomb = this.flashingBomb;
                    const consecutiveFlashing = this.consecutiveFlashing;
                    const powerAt = this.powerAt;
                    const bonusAt = this.bonusAt;
                    const bonusInterval = this.bonusInterval;
                    this.resetLevel();
                    this.collected = collected;
                    this.flashingBomb = flashingBomb;
                    this.consecutiveFlashing = consecutiveFlashing;
                    this.powerAt = powerAt;
                    this.bonusAt = bonusAt;
                    this.bonusInterval = bonusInterval;
                }
            }
            return;
        }
        const fired = this.triggerFire(input);
        this.updateVertical(input, fired);
        this.updateHorizontal(input);
        this.collectBomb();
        if (this.levelDelay > 0) return;
        if (this.verticalState === "ground" && this.canMove("down")) this.beginFalling();
        this.updateActors();
        this.checkCollisions();
    }
}