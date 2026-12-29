# regex-automata

[![CI](https://github.com/RodrigoGomesDev/regex-automata/actions/workflows/ci.yml/badge.svg)](https://github.com/RodrigoGomesDev/regex-automata/actions/workflows/ci.yml)

A regular-expression compiler that turns a pattern into an NFA, a DFA and a minimal DFA, draws all three, animates the match step by step, and decides how the languages of two patterns relate.

**Live demo:** https://rodrigogomesdev.github.io/regex-automata/

![regex-automata showing the minimal DFA for (a|b)*abb accepting "babaabb"](docs/screenshot.png)

## Features

- **Hand-written engine.** Lexer, recursive-descent parser, Thompson construction, subset construction and Hopcroft minimization. No parsing libraries, and the JavaScript `RegExp` engine is never used for matching (only as a test oracle).
- **Three automata, side by side.** Tabs for the NFA, the DFA and the minimal DFA, plus the AST. State counts for each stage (e.g. `NFA 14 → DFA 5 → minimal 4`).
- **Step-by-step animation.** Play, pause, step forward/back, reset and speed control. Active states, the transition just taken and the current character on the input tape are highlighted. Click any tape cell to jump to it.
- **Language comparison.** Equivalence, containment, disjointness or partial overlap of two patterns, with a shortest witness string for each side. A witness loads into the test string with one click.
- **Match highlighting.** All matches in the test string (leftmost-longest), plus a full-match indicator.
- **Compact alphabets.** Character classes are partitioned into disjoint symbol classes, so `[a-z]` is one transition, not 26.
- **Helpful errors.** Syntax errors point at the exact position in the pattern (`Nothing to repeat at position 2`).
- **Shareable state.** Both patterns and the test string live in the URL hash.
- **Responsive.** Works from 360px wide; the graph pans by dragging and zooms with buttons, two-finger pinch or Ctrl + scroll.

## How it works

```
 pattern ──► lexer ──► parser ──► AST ──► Thompson ──► NFA ──► subset ──► DFA ──► Hopcroft ──► minimal DFA
                                                               construction        refinement
                                          ▲                     ▲
                                          │                     └── alphabet partition (symbol classes)
                                          └── NFA simulation drives the animation
```

1. **Lexing** (`src/core/lexer.ts`) turns the pattern into tokens. Character classes, escapes and `.` are resolved here into `CharSet`s: sorted, disjoint code-unit ranges.
2. **Parsing** (`src/core/parser.ts`) is recursive descent over `alternation → concat → repeat → atom` and produces a typed AST with source spans.
3. **Thompson's construction** (`src/core/nfa.ts`) builds an ε-NFA with one start and one accept state. `^` and `$` become zero-width *assertion* edges that the ε-closure only follows when they hold (position 0 / end of input).
4. **Alphabet partitioning** (`src/core/alphabet.ts`) splits the code-unit space at every range boundary and groups the pieces by which sets contain them. Each group is one input symbol for the DFA.
5. **Subset construction** (`src/core/dfa.ts`) turns sets of NFA states into DFA states. Each DFA state tracks two flags: `accepting` (a match may end here) and `acceptingAtEnd` (it accepts only if the input ends here, which is how `$` is handled).
6. **Hopcroft minimization** refines the partition of states, including an explicit dead state, by splitting blocks against their predecessors in O(kn log n). States that can never accept disappear, and the rest are renumbered in BFS order.
7. **Matching** (`src/core/match.ts`): `fullMatch` runs the DFA once. `findAll` scans for leftmost-longest matches, which is POSIX semantics and what a DFA gives naturally, memoizing the (state, position) pairs that cannot reach another accept so the scan stays linear. `simulateNfa` records the active-state set at every position for the animation.
8. **Comparison** (`src/core/compare.ts`) walks the product of two DFAs breadth-first over their joint alphabet, so the first string found on each side is a shortest one.

The engine in `src/core/` is framework-free (ESLint stops it from importing the UI or touching the DOM) and has a small public API:

```ts
import { Regex, compile } from './src/core';

const re = new Regex('#[0-9a-fA-F]{6}');
re.matches('#8b7bff');               // true (full match)
re.findAll('bg #0b0b0d, fg #ececef'); // [{ start: 3, end: 10, text: '#0b0b0d' }, ...]

const { stats } = compile('(a|b)*abb');
// { nfaStates: 14, dfaStates: 5, minDfaStates: 4, symbolClasses: 2, ... }
```

## Supported syntax

| Construct | Examples |
| --- | --- |
| Literals and identity escapes | `a`, `\.`, `\\`, `\(`, `\[` |
| Character escapes | `\n \r \t \v \f \0`, `\x41`, `é`, `\cJ` |
| Class escapes | `\d \D \w \W \s \S` |
| Any character except line terminators | `.` |
| Character classes | `[a-z0-9_]`, `[^"\n]`, `[\d.-]`, `[]`, `[^]` |
| Alternation and grouping | `a\|b`, `(ab)`, `(?:ab)`, `(?<name>ab)` |
| Quantifiers (greedy) | `* + ?`, `{n}`, `{n,}`, `{n,m}` (counts up to 1000) |
| Anchors | `^`, `$` (anywhere in the pattern) |

Matching works on UTF-16 code units, like a JavaScript `RegExp` without flags.

## Running locally

Requires Node.js 20.19+ (or 22.12+).

```bash
npm install
npm run dev        # http://localhost:5173/regex-automata/
npm run build      # production build in dist/
npm run preview    # serve the build
```

## Testing

```bash
npm test           # run the suite once
npm run coverage   # with coverage for src/core
npm run lint
npm run typecheck
```

Most are focused unit tests for each stage: char sets, lexer, parser and error positions, NFA, alphabet partitioning, DFA, minimization, matching, traces and label formatting, plus limits on hostile patterns and inputs. There is also a seeded **property-based** suite that generates random patterns and inputs within the supported subset and checks that:

- full-match results agree with `new RegExp('^(?:p)$')`;
- "is there any match" agrees with `RegExp.prototype.test`;
- the list of matches equals a brute-force leftmost-longest scan, anchors included;
- comparison verdicts and witness lengths agree with exhaustive enumeration of short strings;
- the first match starts at the same index as `RegExp.exec`, is never shorter, and is itself a valid match;
- the NFA simulation, the DFA and the minimal DFA accept exactly the same strings;
- minimization never adds states and is idempotent.

`src/core` has about 99% line coverage.

## Limitations and next steps

- **No captures, backreferences, lookaround, lazy quantifiers or word boundaries.** These need more than a plain DFA. Lazy quantifiers and lookaround are rejected with a clear error.
- **Leftmost-longest, not leftmost-first.** `a|ab` on `"ab"` matches `"ab"` here and `"a"` in JavaScript. Whether a match exists and where it starts are always the same.
- **No flags yet** (`i`, `m`, `s`, `u`). Case-insensitivity would be a small change to the char sets; Unicode mode would mean switching from code units to code points.
- **Subset construction can blow up** exponentially (e.g. `(a|b)*a(a|b){12}`). Compilation is bounded to 5,000 DFA states, 1,000,000 table entries and a fixed closure budget, and the limit hit is reported. A lazy DFA (building states on demand during matching) is the natural next step.
- Groups nest at most 500 deep.
- Graphs beyond 400 states, 600 edges or 150 edges more than states are not drawn; matching, stepping and comparison still apply.
- Stepping covers the first 1,000 characters of the test string.
- Large NFAs get dense; collapsing ε-chains in the view would help.

## License

[MIT](LICENSE) © 2026 Rodrigo Gomes
