export interface Point {
    x: number;
    y: number;
}

export interface Level {
    header: Uint8Array;
    bombs: Point[];
    platforms: Point[];
}

const LEVEL_POINTERS = 0x2340;
const LEVEL_DATA_END = 0x27a5;
const SPRITE_DATA = 0x1d1f;

export function decodeSprite(memory: Uint8Array, spriteIndex: number, multicolor: boolean): Uint8Array {
    if (memory.length !== 0x10000 || !Number.isInteger(spriteIndex) || spriteIndex < 0 || spriteIndex >= 18) {
        throw new Error("Invalid original memory image or sprite number.");
    }

    const pixels = new Uint8Array(16 * 16);
    const start = SPRITE_DATA + spriteIndex * 32;
    for (let row = 0; row < 16; row++) {
        for (let column = 0; column < 16; column++) {
            const value = memory[start + row * 2 + Math.floor(column / 8)];
            pixels[row * 16 + column] = multicolor
                ? (value >> (6 - 2 * (Math.floor(column / 2) % 4))) & 3
                : ((value >> (7 - column % 8)) & 1) * 2;
        }
    }
    return pixels;
}

export function decodeGlyph(memory: Uint8Array, address: number): Uint8Array {
    if (memory.length !== 0x10000 || address < 0 || address + 8 > memory.length) {
        throw new Error("Invalid original glyph address.");
    }
    return Uint8Array.from(memory.subarray(address, address + 8));
}

export function decodeLevel(memory: Uint8Array, levelIndex: number): Level {
    if (memory.length !== 0x10000 || !Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex >= 16) {
        throw new Error("Invalid original memory image or level number.");
    }

    const pointerAddress = LEVEL_POINTERS + levelIndex * 2;
    const pointer = memory[pointerAddress] | (memory[pointerAddress + 1] << 8);
    if (pointer < 0x2360 || pointer + 20 > LEVEL_DATA_END) {
        throw new Error(`Invalid level ${levelIndex + 1} pointer.`);
    }

    const header = Uint8Array.from(memory.subarray(pointer, pointer + 20));
    let cursor = pointer + 20;

    function decodeSegments(spacing: number, maxX: number, maxY: number): Point[] {
        const points: Point[] = [];
        while (cursor < LEVEL_DATA_END) {
            const count = memory[cursor++];
            if (count === 0xff) {
                return points;
            }
            const length = count & 0x7f;
            if (length === 0 || cursor + 1 >= LEVEL_DATA_END) {
                throw new Error(`Invalid level ${levelIndex + 1} segment.`);
            }
            const x = memory[cursor++];
            const y = memory[cursor++];
            for (let index = 0; index < length; index++) {
                const point = {
                    x: x + ((count & 0x80) === 0 ? spacing * index : 0),
                    y: y + ((count & 0x80) !== 0 ? spacing * index : 0),
                };
                if (point.x < 1 || point.x > maxX || point.y < 1 || point.y > maxY) {
                    throw new Error(`Level ${levelIndex + 1} has an out-of-bounds segment.`);
                }
                points.push(point);
            }
        }
        throw new Error(`Level ${levelIndex + 1} is missing a segment terminator.`);
    }

    const bombs = decodeSegments(2, 28, 23);
    const platforms = decodeSegments(1, 29, 24);
    if (bombs.length !== 25) {
        throw new Error(`Level ${levelIndex + 1} has ${bombs.length} bombs instead of 25.`);
    }
    return { header, bombs, platforms };
}