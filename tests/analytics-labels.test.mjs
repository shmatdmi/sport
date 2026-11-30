import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("analytics labels retain their Russian text", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /\u0421\u0440\u0435\u0437 \u043f\u043e \u043f\u0435\u0440\u0438\u043e\u0434\u0430\u043c/);
  assert.match(page, /\u0420\u0430\u0441\u043f\u0440\u0435\u0434\u0435\u043b\u0435\u043d\u0438\u0435 \u043f\u043e \u043c\u0435\u0441\u0442\u0430\u043c/);
  assert.doesNotMatch(page, /\?{3,}/);
});

