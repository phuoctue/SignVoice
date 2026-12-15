`sign-sentences.json` is copied unchanged from
`apps/website/lib/sign-sentences.json` at ff3aea1f (2026-12-15).
Original source: `vsl200_toolkit/cau_ghep_208.txt`, tokenized with `vocab.csv`
(2026-12-13), as documented by `apps/website/lib/sign-suggestions.ts`.
Suggestions use only this local Vietnamese corpus; no camera frames or user
history are sent. Ranking matches the web's longest suffix then occurrence count;
equal counts use Dart string order instead of the browser's locale collation.
