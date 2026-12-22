export interface HighScoreEntry {
    initials: string;
    score: number;
}

export interface HighScoreDraft {
    initials: readonly string[];
    score: number;
    cursor: number;
}

export const HIGH_SCORE_LIMIT = 10;

export function qualifiesForHighScore(scores: readonly HighScoreEntry[], score: number): boolean {
    if (!Number.isSafeInteger(score) || score <= 0) return false;
    return scores.length < HIGH_SCORE_LIMIT || score > scores[scores.length - 1].score;
}

export function insertHighScore(scores: readonly HighScoreEntry[], entry: HighScoreEntry): HighScoreEntry[] {
    if (!/^[A-Z]{3}$/.test(entry.initials) || !Number.isSafeInteger(entry.score) || entry.score <= 0) {
        throw new Error("Invalid high score entry.");
    }
    if (!qualifiesForHighScore(scores, entry.score)) return [...scores];

    const index = scores.findIndex((score) => entry.score > score.score);
    const updated = [...scores];
    updated.splice(index < 0 ? updated.length : index, 0, entry);
    return updated.slice(0, HIGH_SCORE_LIMIT);
}

export function parseHighScores(serialized: string): HighScoreEntry[] {
    const parsed: unknown = JSON.parse(serialized);
    if (!Array.isArray(parsed)) throw new Error("Stored high scores must be an array.");

    const scores: HighScoreEntry[] = [];
    for (const entry of parsed) {
        if (typeof entry !== "object" || entry === null
            || !("initials" in entry) || !("score" in entry)
            || typeof entry.initials !== "string" || !/^[A-Z]{3}$/.test(entry.initials)
            || typeof entry.score !== "number" || !Number.isSafeInteger(entry.score) || entry.score <= 0) {
            throw new Error("Stored high score entry is invalid.");
        }
        scores.push({ initials: entry.initials, score: entry.score });
    }

    return scores.sort((left, right) => right.score - left.score).slice(0, HIGH_SCORE_LIMIT);
}
