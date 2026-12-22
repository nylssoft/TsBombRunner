# From a Magazine PDF to a Browser Game

## The Original Game

Bomb Runner was originally created for the Commodore 64 by cousins Niels Stockfleth and Mark Kannenberg. It was published as the "Listing des Monats" in the January 1988 issue of Happy Computer. The magazine describes a game inspired by the arcade game Bomb Jack, with 16 levels, bombs to collect, enemies, and bonus items.

This project revisits that original game through a conversation between an original author and GitHub Copilot, an AI programming assistant. The goal is to create a TypeScript browser version that follows the original behavior as closely as possible.

## One Source for the Game

The Happy Computer PDF was the sole source of the original Bomb Runner material used in this reconstruction. It supplied the printed machine-code listing, checksums, game description, and a reference screenshot. The PDF is kept locally at `analysis/happy-computer-n51-1988-01.pdf` and is ignored by Git. No original assembly source file or original game disk was used in the work described here.

The PDF was not the only tool or software input. The project already had a small TypeScript/Vite starter, and the work used OCR, Python and `py65`, VICE and its C64 ROMs, Node.js, browser tools, and third-party packages. Those tools helped read, execute, test, and present the game; they were not alternative sources for Bomb Runner's original game code.

## Reading the Listing

The magazine pages are scans, so the listing first had to be converted from images into text. AI-assisted OCR produced [an initial draft](analysis/bomb-runner-ocr-draft.txt). A character classifier was then used to re-read the listing, and each row was compared with the printed MSE checksum. The results and alternative readings were recorded in [the checksum review](analysis/bomb-runner-checksum-review.txt).

This was not a perfect transcription process. Similar-looking hexadecimal characters and checksum digits could be misread, and the listing addresses were reconstructed sequentially rather than independently verified by OCR. An 8-bit checksum is useful for detecting errors, but a match does not prove that every byte in a row is correct.

The resulting [hex listing](analysis/bomb-runner-packed-unverified.hex.txt) and [binary](analysis/bomb-runner-packed-unverified.bin) represent the same 6,104 bytes, loaded at `$0801`. The separate checksum at the end of each printed row is not part of the program. The binary remained explicitly labeled unverified.

## Recovering the Game

The AI assistant inspected the beginning of the listing and identified a BASIC loader followed by compressed data and two 6502 decompression stages. The first stage unpacks backward into `$E77C-$FFFF`, then relocates a second unpacker to low memory. The second stage produces a new program beginning at `$0801`.

To reproduce the process, the assistant wrote [unpack_bomb_runner.py](analysis/unpack_bomb_runner.py), which executes the original unpacking routines with the `py65` 6502 emulator. It accounts for an undocumented 6510 instruction used by the second stage. The resulting program is provided both as [a C64 PRG](analysis/bomb-runner-unpacked-unverified.prg), with its two-byte load address, and as [raw bytes](analysis/bomb-runner-unpacked-unverified.bin).

The program then performs another startup operation: it copies `$0C80-$237D` to `$10A7-$27A4` before entering the game. The assistant captured [a synthetic 64 KiB memory image](analysis/bomb-runner-relocated-memory-unverified.bin) at that point. This made it possible to disassemble routines at their runtime addresses. It is not a complete C64 snapshot: ROM, hardware state, and uninitialized RAM are not represented as a real machine would provide them.

## Finding Transcription Errors

The first extracted PRG ran in VICE, but the original author reported corrupted graphics and shared a screenshot. The assistant compared it with the magazine and traced the game's level loader. In the initial extraction, the loader read its first level pointer as `$0000`, while a plausible pointer table appeared nine bytes later than expected. The extracted program was also nine bytes longer than the 7,039-byte unpacked size stated in the magazine.

Tracing the two decompression stages back to the printed listing and inspecting a magnified PDF crop revealed a mistake at `$1746`: `85` had been selected where the scan read `65`. The printed checksum for that row had also been misread as `bb` instead of `ba`. Correcting the byte restored the expected program length and aligned the level-pointer table.

A structural check of all 16 decoded levels then exposed a second problem in level 10. The PDF scan supported `c5` at `$1F91` and `5e` at `$1F94`, rather than the selected `05` and `5c`. Both alternatives matched the row checksum, illustrating why the checksum alone was insufficient. After these corrections, all 16 level records passed the extractor's bounds and 25-bomb checks.

VICE independently executed the corrected packed program and produced bytes matching the extracted files at both decompression boundaries. The corrected PRG displayed a coherent level, and the original author reported that the game ran very well in VICE. These results support the corrections; they do not prove that every remaining OCR reading is correct.

## Translating to TypeScript

The AI assistant partially disassembled the relocated program and used the instructions, VICE observations, and magazine description to guide a native browser implementation. This is a translation of recovered behavior, not the original assembly source and not a complete C64 emulator.

- [original.ts](src/original.ts) decodes the game's compact level records, sprite frames, and character glyphs from the recovered memory image.
- [engine.ts](src/engine.ts) implements game state, player movement, collisions, bombs, enemies, bonuses, scoring, and level transitions.
- [renderer.ts](src/renderer.ts) draws the game on a canvas using recovered game artwork.
- [audio.ts](src/audio.ts) plays SID effects and the completion melody captured by running the original sound routines in VICE.
- [Game.ts](src/Game.ts) connects the engine to keyboard and touch input, the canvas, sound, and browser controls.

The assistant used targeted VICE traces to check selected details rather than relying only on plausible-looking gameplay. Examples include the initial left-movement sequence, the first 80 updates of a jump, and the first robot's descent and a controlled landing. VICE also confirmed that the first collected bomb scores zero, the next flashing bomb scores 100, and a vulnerable enemy scores 400. These checks are captured alongside data and gameplay tests in [original.test.ts](tests/original.test.ts).

The browser version was built with Vite and tested at desktop and mobile viewport sizes. The checks exercised rendering, keyboard and touch start, pause, restart, mute, and audio loading and playback.

## Current Limits

The port is playable, but exact equivalence with the C64 game has not been established. In particular, enemy targeting, hardware-timer randomness, overall timing, collision details, sound timing, and later gameplay need further comparison with the original. The recorded SID samples reproduce captured effects, not a live emulation of the SID chip.

The transcription also remains unverified: 62 rows are still marked as OCR-suggested readings in the review. The development process demonstrates how the PDF can serve as the source for recovering and translating the game, while preserving the distinction between observed behavior, inferred behavior, and behavior still to be checked.