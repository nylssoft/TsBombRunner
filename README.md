# Bomb Runner

A playable TypeScript browser port of the Commodore 64 game by Niels Stockfleth and Mark Kannenberg, published in *Happy Computer* in January 1988.

The port uses recovered level layouts and artwork, plus SID sound effects recorded in VICE. Collect the bombs, avoid enemies, and use bonus items as you progress through 16 levels.

Enemy contact is deliberately forgiving: a life is lost only when at least 16 opaque player and enemy pixels overlap. Newly spawned ghosts stay harmless longer before turning into robots, and surviving robots get the same harmless ghost phase when a power-up ends. Power-ups and frightened enemies remain responsive to any pixel contact.

## Play locally

Install Node.js 24, then run:

```sh
npm ci
npm start
```

Open the address printed by Vite, normally `http://localhost:8080`.

## Controls

| Action | Keyboard | Standard gamepad |
| --- | --- | --- |
| Start / fire / jump | Space or Enter | Bottom face button (A / Cross) |
| Move left or right | Left / Right arrows or `A` / `D` | D-pad or left stick |
| Higher jump | Hold Up or `W` while firing | Hold Up on the D-pad or left stick while firing |
| Pause / resume | Escape | Start / Options |

The Help button opens an in-game guide and displays the game version. On-screen buttons provide touch controls, mute, pause, and restart. Slide between Left and Right without lifting your finger; use Jump or High Jump with your other thumb. The title and high-score screens alternate about every 10 seconds. Qualifying scores are entered with three initials; use Up/Down to change a letter, Left/Right to choose a letter, and Fire to save. On touch screens, use Letter +, Left/Right, and Save. Press a gamepad button to make it available to the browser. For a gamepad without a standard mapping, open Help, select the device under Gamepad controls, and configure each action; release all controls before starting. Release and use each detected control again to confirm it, or choose another control. Down and Pause are optional. The mapping is saved per device in the current browser and can be reconfigured in Help. Some browsers may also require a keyboard, mouse, or touch interaction before sound can play.

The game loads the top ten scores from the Myna API at `/api/bomb-runner/highscore`. If the API is unavailable, it uses the locally stored table and keeps new scores locally. Local-only scores are not automatically submitted later; a successful API load replaces the local table. The local Vite server does not provide the API.

## Development

```sh
npm test              # Automated tests, including recovered-data and VICE-trace regressions
npm run typecheck     # TypeScript checks
npm run build         # Production site in dist/
```

The build uses relative asset paths and can be hosted under a subpath; the high-score API path remains relative to the origin root. The browser game and tests use the recovered [C64 memory image](analysis/bomb-runner-relocated-memory-unverified.bin); the recorded sound assets are in `src/`.

## Original game and fidelity

The C64 program was recovered from the magazine's packed machine-code listing. The transcription, checksum review, extractor, and generated binaries are in [analysis/](analysis/). The [C64 PRG](analysis/bomb-runner-unpacked-unverified.prg) can be run in VICE. The locally supplied magazine PDF is ignored by Git.

Selected movement, robot, and scoring behavior has been checked against VICE.

See [DEVELOPMENT.md](DEVELOPMENT.md) for the recovery history, verification details, and links to the original-game artifacts.

To regenerate those artifacts, install `py65` 1.2.0 in a Python environment and run `python3 analysis/unpack_bomb_runner.py`. It checks both unpacking stages, relocation, and the structure of all 16 levels; it does not verify the whole game.

## License

Copyright (c) 1986-2027 Niels Stockfleth and Mark Kannenberg.

This project is licensed under [GPL-3.0-only](LICENSE).

The Press Start 2P font is licensed separately under the [SIL Open Font License 1.1](src/public/press-start-2p-OFL.txt).

The authors' photo in the help is reproduced from *Happy Computer*, January 1988, page 36.
