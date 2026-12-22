import "bootstrap/dist/css/bootstrap.min.css";
import "./Game.css";

const canvas = document.querySelector<HTMLCanvasElement>("#playground");
if (!canvas) {
    throw new Error("The game canvas was not found.");
}

const context = canvas.getContext("2d");
if (!context) {
    throw new Error("The game canvas could not be initialized.");
}

context.fillStyle = "#17133b";
context.fillRect(0, 0, canvas.width, canvas.height);
context.textAlign = "center";
context.fillStyle = "#ddd5ff";
context.font = "bold 36px monospace";
context.fillText("BOMB RUNNER", canvas.width / 2, canvas.height / 2 - 12);
context.fillStyle = "#a99cdb";
context.font = "16px monospace";
context.fillText("GAME IN DEVELOPMENT", canvas.width / 2, canvas.height / 2 + 28);
