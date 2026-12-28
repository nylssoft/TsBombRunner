import { GamepadCalibration, type GamepadMapping, type GamepadSnapshot } from "./gamepad-mapping";
import type { Language } from "./Localization";

const text = {
    en: {
        label: "Nonstandard gamepad",
        waiting: "Press a gamepad button to make it available, then select it here.",
        start: "Configure gamepad",
        cancel: "Cancel",
        skip: "Skip",
        retry: "Try another control",
        ready: "Release all controls before starting. Each action can use one button or axis direction.",
        prompt: "Press or move the control for",
        confirm: "Release and use the same control again to confirm",
        button: "Button",
        axis: "Axis",
        duplicate: "That control is already assigned. Release it and choose another.",
        disconnected: "The gamepad disconnected. Connect it and start again.",
        saved: "Gamepad controls saved on this browser. Close Help to play.",
        error: "Could not save gamepad controls. Check browser storage and try again.",
        actions: { left: "Left", right: "Right", up: "Up / high jump", down: "Down (optional)", fire: "Start / jump", pause: "Pause (optional)" },
    },
    de: {
        label: "Nicht standardisiertes Gamepad",
        waiting: "Drücke eine Gamepad-Taste, damit es erkannt wird, und wähle es hier aus.",
        start: "Gamepad konfigurieren",
        cancel: "Abbrechen",
        skip: "Überspringen",
        retry: "Anderes Bedienelement wählen",
        ready: "Lass vor dem Start alle Bedienelemente los. Jede Aktion kann eine Taste oder Achsenrichtung verwenden.",
        prompt: "Drücke oder bewege das Bedienelement für",
        confirm: "Lass das Bedienelement los und betätige es erneut zur Bestätigung für",
        button: "Taste",
        axis: "Achse",
        duplicate: "Dieses Bedienelement ist bereits belegt. Lass es los und wähle ein anderes.",
        disconnected: "Das Gamepad wurde getrennt. Verbinde es und beginne erneut.",
        saved: "Gamepad-Steuerung in diesem Browser gespeichert. Schließe die Hilfe zum Spielen.",
        error: "Gamepad-Steuerung konnte nicht gespeichert werden. Prüfe den Browserspeicher und versuche es erneut.",
        actions: { left: "Links", right: "Rechts", up: "Oben / hoher Sprung", down: "Unten (optional)", fire: "Start / Sprung", pause: "Pause (optional)" },
    },
};

export class GamepadSetup {
    private readonly select: HTMLSelectElement;
    private readonly start: HTMLButtonElement;
    private readonly cancel: HTMLButtonElement;
    private readonly skip: HTMLButtonElement;
    private readonly retry: HTMLButtonElement;
    private readonly message: HTMLElement;
    private readonly labels: typeof text.en | typeof text.de;
    private pads: GamepadSnapshot[] = [];
    private signature = "";
    private calibration: { index: number; id: string; wizard: GamepadCalibration } | undefined;

    constructor(
        container: HTMLElement,
        language: Language,
        private readonly save: (id: string, mapping: GamepadMapping) => boolean,
    ) {
        this.labels = text[language];
        container.innerHTML = `
            <label for="gamepad-device"></label>
            <select id="gamepad-device" class="form-select form-select-sm my-2"></select>
            <p class="gamepad-setup-message" role="status" aria-live="polite"></p>
            <div class="gamepad-setup-buttons">
                <button type="button" class="btn btn-sm btn-outline-light gamepad-start"></button>
                <button type="button" class="btn btn-sm btn-outline-light gamepad-skip" hidden></button>
                <button type="button" class="btn btn-sm btn-outline-light gamepad-retry" hidden></button>
                <button type="button" class="btn btn-sm btn-outline-light gamepad-cancel" hidden></button>
            </div>`;
        const label = container.querySelector("label");
        const select = container.querySelector<HTMLSelectElement>("select");
        const start = container.querySelector<HTMLButtonElement>(".gamepad-start");
        const skip = container.querySelector<HTMLButtonElement>(".gamepad-skip");
        const retry = container.querySelector<HTMLButtonElement>(".gamepad-retry");
        const cancel = container.querySelector<HTMLButtonElement>(".gamepad-cancel");
        const message = container.querySelector<HTMLElement>(".gamepad-setup-message");
        if (!label || !select || !start || !skip || !retry || !cancel || !message) {
            throw new Error("The gamepad configuration controls could not be initialized.");
        }
        this.select = select;
        this.start = start;
        this.skip = skip;
        this.retry = retry;
        this.cancel = cancel;
        this.message = message;
        label.textContent = this.labels.label;
        start.textContent = this.labels.start;
        skip.textContent = this.labels.skip;
        retry.textContent = this.labels.retry;
        cancel.textContent = this.labels.cancel;
        this.message.textContent = this.labels.waiting;
        this.start.disabled = true;

        start.addEventListener("click", () => {
            const pad = this.pads.find((item) => item.index === Number(this.select.value));
            if (!pad) return;
            this.calibration = { index: pad.index, id: pad.id, wizard: new GamepadCalibration(pad) };
            this.renderPrompt();
        });
        cancel.addEventListener("click", () => {
            this.calibration = undefined;
            this.renderIdle(this.labels.ready);
        });
        skip.addEventListener("click", () => {
            if (!this.calibration) return;
            this.calibration.wizard.skip();
            this.advance();
        });
        retry.addEventListener("click", () => {
            const calibration = this.calibration;
            if (!calibration) return;
            const pad = this.pads.find((item) => item.index === calibration.index && item.id === calibration.id);
            if (!pad) return;
            calibration.wizard.retry(pad);
            this.renderPrompt();
        });
    }

    private renderIdle(message: string): void {
        this.select.disabled = false;
        this.start.disabled = this.pads.length === 0;
        this.start.hidden = false;
        this.skip.hidden = true;
        this.retry.hidden = true;
        this.cancel.hidden = true;
        this.message.textContent = message;
    }

    private renderPrompt(): void {
        const action = this.calibration?.wizard.action;
        if (!action) return;
        this.select.disabled = true;
        this.start.hidden = true;
        this.cancel.hidden = false;
        this.skip.hidden = action !== "down" && action !== "pause";
        const candidate = this.calibration?.wizard.pending;
        this.retry.hidden = !candidate;
        if (candidate) {
            const name = candidate.type === "button"
                ? `${this.labels.button} ${candidate.index}`
                : `${this.labels.axis} ${candidate.index} (${candidate.direction > 0 ? "+" : "-"})`;
            this.message.textContent = `${name}. ${this.labels.confirm}: ${this.labels.actions[action]}`;
        } else {
            this.message.textContent = `${this.labels.prompt}: ${this.labels.actions[action]}`;
        }
    }

    private advance(): void {
        if (!this.calibration) return;
        const { id, wizard } = this.calibration;
        if (wizard.action) {
            this.renderPrompt();
            return;
        }
        const mapping = wizard.mapping;
        this.calibration = undefined;
        this.renderIdle(mapping && this.save(id, mapping) ? this.labels.saved : this.labels.error);
    }

    poll(gamepads: readonly (GamepadSnapshot | null)[], enabled: boolean): void {
        this.pads = gamepads.filter((pad): pad is GamepadSnapshot =>
            !!pad && pad.connected && pad.mapping !== "standard");
        const signature = JSON.stringify(this.pads.map((pad) => [pad.index, pad.id]));
        if (signature !== this.signature) {
            this.signature = signature;
            const selected = this.select.value;
            this.select.replaceChildren();
            for (const pad of this.pads) {
                const option = document.createElement("option");
                option.value = String(pad.index);
                option.textContent = pad.id;
                this.select.append(option);
            }
            if (this.pads.some((pad) => String(pad.index) === selected)) this.select.value = selected;
            if (!this.calibration) this.renderIdle(this.pads.length ? this.labels.ready : this.labels.waiting);
        }
        if (!this.calibration) return;
        const pad = this.pads.find((item) =>
            item.index === this.calibration!.index && item.id === this.calibration!.id);
        if (!pad) {
            this.calibration = undefined;
            this.renderIdle(this.labels.disconnected);
            return;
        }
        if (!enabled) {
            this.calibration.wizard.synchronize(pad);
            return;
        }
        const result = this.calibration.wizard.poll(pad);
        if (result === "candidate") this.renderPrompt();
        else if (result === "confirmed") this.advance();
        else if (result === "duplicate") this.message.textContent = this.labels.duplicate;
    }
}
