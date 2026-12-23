// A small opening book: variety for the computer and names for the review.
function createOpenings() {
  const BOOK = `
Ruy Lopez|e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1
Berlin Defence|e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4
Italian Game|e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6
Two Knights Defence|e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5
Scotch Game|e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6
Four Knights Game|e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 f1b5 f8b4
Petrov Defence|e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4
Philidor Defence|e2e4 e7e5 g1f3 d7d6 d2d4 g8f6 b1c3 b8d7
King's Gambit|e2e4 e7e5 f2f4 e5f4 g1f3 g7g5
Vienna Game|e2e4 e7e5 b1c3 g8f6 f2f4 d7d5
Sicilian Najdorf|e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6
Sicilian Dragon|e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6
Sicilian Sveshnikov|e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5
Sicilian Taimanov|e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6
Sicilian Alapin|e2e4 c7c5 c2c3 g8f6 e4e5 f6d5
Closed Sicilian|e2e4 c7c5 b1c3 b8c6 g2g3 g7g6
French Winawer|e2e4 e7e6 d2d4 d7d5 b1c3 f8b4 e4e5 c7c5
French Tarrasch|e2e4 e7e6 d2d4 d7d5 b1d2 g8f6 e4e5 f6d7
French Advance|e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6
Caro-Kann Classical|e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5
Caro-Kann Advance|e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6
Scandinavian Defence|e2e4 d7d5 e4d5 d8d5 b1c3 d5a5
Pirc Defence|e2e4 d7d6 d2d4 g8f6 b1c3 g7g6 g1f3 f8g7
Alekhine Defence|e2e4 g8f6 e4e5 f6d5 d2d4 d7d6
Queen's Gambit Declined|d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7
Queen's Gambit Accepted|d2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6
Slav Defence|d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4
London System|d2d4 d7d5 g1f3 g8f6 c1f4 e7e6 e2e3 c7c5
King's Indian Defence|d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8
Grünfeld Defence|d2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5
Nimzo-Indian Defence|d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 d1c2 e8g8
Queen's Indian Defence|d2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7
Benoni Defence|d2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5
Dutch Defence|d2d4 f7f5 g2g3 g8f6 f1g2 e7e6
English Opening|c2c4 e7e5 b1c3 g8f6 g1f3 b8c6
Symmetrical English|c2c4 c7c5 b1c3 b8c6 g2g3 g7g6
Réti Opening|g1f3 d7d5 c2c4 e7e6 g2g3 g8f6
King's Indian Attack|g1f3 d7d5 g2g3 g8f6 f1g2 e7e6
Italian Game|e2e4 e7e5 g1f3 b8c6 f1c4
Two Knights Defence|e2e4 e7e5 g1f3 b8c6 f1c4 g8f6
Ruy Lopez|e2e4 e7e5 g1f3 b8c6 f1b5
Scotch Game|e2e4 e7e5 g1f3 b8c6 d2d4
Petrov Defence|e2e4 e7e5 g1f3 g8f6
French Defence|e2e4 e7e6 d2d4 d7d5
Caro-Kann Defence|e2e4 c7c6 d2d4 d7d5
Scandinavian Defence|e2e4 d7d5
Queen's Gambit|d2d4 d7d5 c2c4
King's Indian Defence|d2d4 g8f6 c2c4 g7g6
King's Pawn Game|e2e4 e7e5
Queen's Pawn Game|d2d4 d7d5
Indian Defence|d2d4 g8f6
Sicilian Defence|e2e4 c7c5
French Defence|e2e4 e7e6
Caro-Kann Defence|e2e4 c7c6
English Opening|c2c4
Réti Opening|g1f3
`.trim().split("\n").map((row) => row.split("|"));
  const lines = BOOK.map(([, moves]) => moves);
  const extends_ = (longer, shorter) => longer === shorter || longer.startsWith(shorter + " ");

  // Name of the longest book line the game has followed.
  function name(ucis) {
    const game = ucis.join(" ");
    let best = "", length = 0;
    for (const [title, moves] of BOOK) {
      if (moves.length > length && extends_(game, moves)) { best = title; length = moves.length; }
    }
    return best;
  }

  // A book reply, weighted by how many lines continue that way.
  function next(ucis, random = Math.random) {
    const game = ucis.join(" ");
    const moves = lines.filter((l) => !game || l.startsWith(game + " ")).map((l) => l.split(" ")[ucis.length]);
    return moves.length ? moves[Math.floor(random() * moves.length)] : null;
  }

  return { name, next, lines };
}

if (typeof module !== "undefined") module.exports = createOpenings;
