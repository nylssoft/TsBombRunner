import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchRemoteHighScores, submitHighScore } from "../src/highscore-api";

const originalFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = originalFetch;
});

test("fetches and validates the Bomb Runner high-score table", async () => {
    let requestedUrl = "";
    globalThis.fetch = async (input) => {
        requestedUrl = String(input);
        return new Response(JSON.stringify([
            { name: "AAA", score: 100 },
            { name: "BBB", score: 250 },
        ]), { status: 200 });
    };

    assert.deepEqual(await fetchRemoteHighScores(), [
        { initials: "BBB", score: 250 },
        { initials: "AAA", score: 100 },
    ]);
    assert.equal(requestedUrl, "/api/bomb-runner/highscore");
});

test("submits three-letter initials with the current level", async () => {
    let requestBody = "";
    globalThis.fetch = async (_input, init) => {
        requestBody = String(init?.body);
        return new Response("true", { status: 200 });
    };

    assert.equal(await submitHighScore({ initials: "ABC", score: 500 }, 4), true);
    assert.deepEqual(JSON.parse(requestBody), {
        Name: "ABC",
        Score: 500,
        Lines: 0,
        Level: 4,
    });
});

test("rejects malformed initials from the API", async () => {
    globalThis.fetch = async () => new Response(
        JSON.stringify([{ name: "ALICE", score: 100 }]),
        { status: 200 },
    );

    await assert.rejects(fetchRemoteHighScores, /Invalid high-score response entry/);
});
