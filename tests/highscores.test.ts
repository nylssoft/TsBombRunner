import assert from "node:assert/strict";
import test from "node:test";
import {
    HIGH_SCORE_LIMIT,
    insertHighScore,
    parseHighScores,
    qualifiesForHighScore,
    type HighScoreEntry,
} from "../src/highscores";

test("high scores qualify by rank and are kept in descending order", () => {
    const scores: HighScoreEntry[] = [
        { initials: "ACE", score: 900 },
        { initials: "BCD", score: 500 },
    ];
    assert.equal(qualifiesForHighScore(scores, 600), true);
    assert.equal(qualifiesForHighScore(scores, 500), true);
    assert.deepEqual(insertHighScore(scores, { initials: "XYZ", score: 600 }), [
        { initials: "ACE", score: 900 },
        { initials: "XYZ", score: 600 },
        { initials: "BCD", score: 500 },
    ]);
});

test("a full high-score table rejects ties at the last place and keeps only ten entries", () => {
    const scores = Array.from({ length: HIGH_SCORE_LIMIT }, (_, index) => ({
        initials: "AAA",
        score: 1000 - index * 100,
    }));
    assert.equal(qualifiesForHighScore(scores, 100), false);
    assert.equal(qualifiesForHighScore(scores, 101), true);
    const updated = insertHighScore(scores, { initials: "XYZ", score: 199 });
    assert.equal(updated.length, HIGH_SCORE_LIMIT);
    assert.equal(updated[HIGH_SCORE_LIMIT - 1].score, 199);
});

test("stored high scores are validated, sorted, and limited", () => {
    const serialized = JSON.stringify([
        { initials: "LOW", score: 20 },
        { initials: "TOP", score: 100 },
    ]);
    assert.deepEqual(parseHighScores(serialized), [
        { initials: "TOP", score: 100 },
        { initials: "LOW", score: 20 },
    ]);
    assert.throws(() => parseHighScores('[{"initials":"bad","score":100}]'), /invalid/i);
});
