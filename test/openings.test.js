const test = require("node:test");
const assert = require("node:assert/strict");
const { Game } = require("../chess.js")();
const book = require("../openings.js")();

test("every book line is legal and unique", () => {
  for (const line of book.lines) {
    const g = new Game();
    for (const uci of line.split(" ")) assert.ok(g.move(uci), `${uci} in ${line}`);
  }
  assert.equal(new Set(book.lines).size, book.lines.length);
});

test("names and replies", () => {
  assert.equal(book.name("e2e4 e7e5 g1f3 b8c6 f1c4".split(" ")), "Italian Game");
  assert.equal(book.name("e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4".split(" ")), "Italian Game");
  assert.equal(book.name(["a2a3"]), "");
  assert.ok(new Game().move(book.next([])));
  assert.equal(book.next(["a2a3"]), null);
});
