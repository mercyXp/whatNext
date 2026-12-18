import assert from "node:assert/strict";
import test from "node:test";

import { markdownToSpeech } from "./speech.ts";

test("markdown is spoken as plain words", () => {
  const spoken = markdownToSpeech(
    "**Hello** [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript) \n- one step\n`code`",
  );
  assert.equal(spoken.includes("*"), false);
  assert.equal(spoken.includes("["), false);
  assert.equal(spoken.includes("]"), false);
  assert.equal(spoken.includes("`"), false);
  assert.equal(spoken.includes("https://"), false);
  assert.match(spoken, /Hello/);
  assert.match(spoken, /MDN/);
  assert.match(spoken, /one step/);
  assert.match(spoken, /code/);
});

test("empty markdown does not invent words", () => {
  assert.equal(markdownToSpeech("   \n\n ** "), "");
});
