import { HIGH_SCORE_LIMIT, type HighScoreEntry } from "./highscores";

const highScoreUrl = "/api/bomb-runner/highscore";

function record(value: unknown): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error("Invalid high-score response: expected an object.");
    }
    return value as Record<string, unknown>;
}

export async function fetchRemoteHighScores(): Promise<HighScoreEntry[]> {
    const response = await fetch(highScoreUrl);
    if (!response.ok) throw new Error(`${highScoreUrl}: ${response.status} ${response.statusText}`);

    const result: unknown = await response.json();
    if (!Array.isArray(result)) throw new Error("Invalid high-score response: expected a list.");

    return result.map((value): HighScoreEntry => {
        const entry = record(value);
        if (typeof entry.name !== "string" || !/^[A-Z]{3}$/.test(entry.name)
            || typeof entry.score !== "number" || !Number.isSafeInteger(entry.score) || entry.score <= 0) {
            throw new Error("Invalid high-score response entry.");
        }
        return { initials: entry.name, score: entry.score };
    }).sort((left, right) => right.score - left.score).slice(0, HIGH_SCORE_LIMIT);
}

export async function submitHighScore(entry: HighScoreEntry, level: number): Promise<boolean> {
    if (!/^[A-Z]{3}$/.test(entry.initials)
        || !Number.isSafeInteger(entry.score) || entry.score <= 0
        || !Number.isSafeInteger(level) || level < 1) {
        throw new Error("Invalid high-score submission.");
    }

    const response = await fetch(highScoreUrl, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
            Name: entry.initials,
            Score: entry.score,
            Lines: 0,
            Level: level,
        }),
    });
    if (!response.ok) throw new Error(`${highScoreUrl}: ${response.status} ${response.statusText}`);

    const result: unknown = await response.json();
    if (typeof result !== "boolean") {
        throw new Error("Invalid high-score response: expected an acceptance result.");
    }
    return result;
}
