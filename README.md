# TsBombRunner

A browser-game starting point for a TypeScript conversion of Bomb Runner, using the same TypeScript, Vite, Bootstrap, and canvas-based approach as TsTetrisArcade. The game screen is a placeholder; gameplay and controls have not been implemented.

## Original listing

`bomb-runner-packed-unverified.hex.txt` and `bomb-runner-packed-unverified.bin` contain the same 6,104 bytes transcribed from the magazine listing. The binary has no load-address header; load it at `$0801`. The listing includes a BASIC loader, a 6502 unpacker beginning at `$080E`, and packed data, not just 6502 instructions.

All rows match their printed MSE checksums, but that does not prove they are correct. In particular, 64 rows contain proposed OCR corrections that still need visual review; see `bomb-runner-checksum-review.txt`. Do not treat either file as a verified copy of the original program.

## Development

Use Node.js 24.

```sh
npm ci
npm start
```

Open the address printed by Vite (normally `http://localhost:8080`). Run `npm run typecheck` to check the TypeScript or `npm run build` to generate the static site in `dist`. The build uses relative asset paths so it can also be hosted under a subpath.
