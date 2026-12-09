# Bookshelf

[![SvelteKit](https://img.shields.io/badge/SvelteKit-3.5.0-FF3E00?style=flat-square&logo=svelte&logoColor=white)](https://svelte.dev/docs/kit)
[![Svelte](https://img.shields.io/badge/Svelte-5.60.2-FF3E00?style=flat-square&logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0.3_strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8.4.1-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Three.js](https://img.shields.io/badge/Three.js-0.187.0-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A526-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
<br>
[![Vitest](https://img.shields.io/badge/Vitest-5.1.2-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev)
[![Playwright](https://img.shields.io/badge/Playwright-1.65.2-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev)
[![Valibot](https://img.shields.io/badge/Valibot-1.6.0-1E293B?style=flat-square)](https://valibot.dev)
[![Blender](https://img.shields.io/badge/Blender-5.3-E87D0D?style=flat-square&logo=blender&logoColor=white)](https://www.blender.org)
[![WCAG](https://img.shields.io/badge/WCAG-2.1_AA-005A9C?style=flat-square)](https://www.w3.org/TR/WCAG21/)

A library catalogue as a **3D bookshelf you can browse**, or as a plain list, with search and filters. Read-only: no
forms, no cookies, no personal data.

**[Try it](https://krishnapilato.github.io/bookshelf-demo/)** — a demo with 10,000 invented books. The live demo shows
only this bookshelf, not the whole Bookshelf suite.

> **Only the shelf.** The live demo shows the browsable bookshelf — the 3D shelf and the list — not the whole Bookshelf
> suite. Catalogue management and back-office features are not part of this demo.

<p align="center">
  <a href="https://krishnapilato.github.io/bookshelf-demo/"><img src="docs/shelf.gif" alt="A book leaves the shelf, opens and goes back to its place; then a search pulls some books out and drops others in" width="100%"></a>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/shelf.png" alt="The oak shelf with 3D book spines, search and filters"></td>
    <td width="50%"><img src="docs/book.png" alt="An open book: title page, a corner curling, the ribbon"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/list.png" alt="The same books as a list: title, author and year"></td>
    <td width="50%" align="center"><img src="docs/phone.png" alt="The shelf and an open book on a phone"></td>
  </tr>
</table>

## At a glance

| What                   | How                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Search and filters** | Text, genre, author initial, year; only books available right now                                                                  |
| **3D shelf**           | Blender models in Three.js, on top of real HTML buttons; without WebGL a CSS shelf takes over                                      |
| **Book in hand**       | It leans out and lands at a three-quarter angle; drag to turn it, pinch or scroll to come closer, throw it down to put it back     |
| **Open it**            | Tap, or pull the cover: printed endpapers, pages that bend and cast shadows, a title page and the library card                     |
| **Living shelf**       | Books drop onto the oak with their weight, lean into gaps, trail behind a fast scroll; a search pulls some out and slides the rest |
| **Share a book**       | An open book has its own address; the back button closes it, a side swipe swaps it with its neighbour in mid-air                   |
| **Feel**               | Paper, cloth and wood sounds, synthesised and placed in space; corners curl, the ribbon swings; a light tap on phones              |
| **Shelf ↔ list**       | Every book flies to its place, with its own weight                                                                                 |
| **Physics**            | Mass, air, inertia and friction in Rust; the browser only receives a table                                                         |
| **Phones first**       | 48 px targets, landscape and notches included                                                                                      |
| **Scale**              | Tested with 10,000 books: the first shelf is 8 kB, the rest arrives when the page is idle or someone searches                      |

## Architecture

```mermaid
flowchart LR
    browser([Browser])
    subgraph server [SvelteKit · server]
        load["+page.server.ts · books/+server.ts"]
        criteria["catalog/criteria.ts<br/>validates the URL"]
        data["server/catalog.ts<br/>the only data access"]
    end
    store[("Supabase<br/>or mock catalogue")]

    browser -- "GET /?q=…&letter=C" --> load
    load --> criteria
    load --> data --> store
```

**The URL is the only view state.** The page changes it, the server answers. Unknown values are ignored.

**3D mirrors the HTML, it does not replace it.** On every useful frame it reads the position and state of the buttons;
when nothing moves, nothing is drawn.

```mermaid
flowchart LR
    subgraph build [At development time]
        blender["blender/ · Python"] -- "npm run model" --> glb["book.glb<br/>book-shelf.glb"]
        rust["physics/ · Rust"] -- "npm run physics" --> table["flight-table.json"]
    end
    subgraph run [In the browser]
        buttons["HTML buttons"] --> scene["scene.ts<br/>shelf"]
        buttons -- "click" --> flight["flight.ts · reading.ts<br/>book in hand"]
        switch["view-switch.ts<br/>shelf ↔ list"]
        scene & flight & switch --> engine["engine.ts<br/>one WebGL context"]
    end
    glb --> engine
    table --> flight & switch
```

**Smooth by construction.** Covers and pages of every book on the shelf are one instanced draw each; the book in hand is a
rig that changes clothes instead of being rebuilt; spines are printed a few milliseconds per frame, sounds in a worker.

**One WebGL context for everything.** It draws off-screen and copies to three surfaces (shelf, flight, book in hand), so
models, programs and printed spines are shared: switching between shelf and list starts in 55 ms the first time and
under 10 ms afterwards, down from 433 ms.

There are two book models: a light one for the shelf, a detailed one for the book in hand. A test compares the
measurements used by TypeScript, Blender and Rust.

### With a server, or without

The same search ([`search.ts`](src/lib/catalog/search.ts), pure functions) runs in two places:

| Version | Where search runs | Data                                       | Command         |
| ------- | ----------------- | ------------------------------------------ | --------------- |
| Site    | SvelteKit server  | Supabase, or mock catalogue in development | `npm run build` |
| Demo    | Browser           | Mock catalogue, one file                   | `npm run demo`  |

The demo, in [`demo/`](demo/), reuses pages and components and only replaces how data is read.

### Choices and their price

| Choice                                   | Why                                                 | Price                                      |
| ---------------------------------------- | --------------------------------------------------- | ------------------------------------------ |
| 3D on top of real `<button>` elements    | Keyboard and screen readers do not depend on WebGL  | Two representations to keep aligned        |
| The whole catalogue in memory            | One search, identical on mock and real data         | Tens of thousands of books, not millions   |
| Physics in Rust, run at development time | No WebAssembly in the browser, strict CSP untouched | Only planned movements, no free collisions |
| A warning is an error                    | The code stays predictable for whoever comes next   | Every change takes a little longer         |

### Why it looks and behaves this way

| Choice                            | Why                                                                                                                                                                                                                                 | Price                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Light theme only                  | A shelf is a lit object: wood, cloth, shadows and reflections are calibrated for one light, and one theme means one set of contrasts to verify                                                                                      | No dark mode at night                         |
| Material 3                        | An open design system people already know from their phones: nothing new to learn. The interface stays quiet, so the books carry the character                                                                                      | Less of a look of its own                     |
| English only                      | The demo speaks to an international audience. Every sentence lives in [`text.ts`](src/lib/text.ts): another language is that file, the genres and a catalogue                                                                       | No language switch                            |
| Invented books and library        | Nothing is borrowed: titles, authors and places are generated, the same at every run                                                                                                                                                | No real covers                                |
| The object is the interface       | No buttons around the book: it opens, turns and goes back the way a real one does. Equivalent controls exist for keyboard and screen readers                                                                                        | A gesture must be discovered: the cover hints |
| Motion answers "where did it go?" | A book leaves its place and returns to it, a search pulls some out and slides the rest, list rows become books. Weight sets the pace. With reduced motion the shelf stands still and views swap; only the book you open still flies | Slower than a cut                             |
| Books never leave the plank       | No fade, no cut: at the edge a book gets thinner until it is gone, and the first one always stops whole                                                                                                                             | The last one may look thinner                 |
| Sound is synthesised              | Friction, crackle and knocks computed in a worker, placed where the book is: no audio files, no licences                                                                                                                            | An approximation, not a recording             |
| A list beside the shelf           | A shelf is for browsing, a list for reading: same books, same address                                                                                                                                                               | Two views to keep aligned                     |

## Security

Only two things come from outside: the search field and the address.

| Risk                         | Defence                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| Code in the field or the URL | Svelte writes it as text; `{@html}` is banned by the linter; CSP with hashes or nonces   |
| Unexpected values in the URL | Filters accepted only if valid, text limited to 80 characters without control characters |
| Query injection              | None possible: search is in memory, text never becomes SQL or a regular expression       |
| Data leaving the page        | CSP `default-src 'none'`: own origin only; no cookies, no third-party resources          |

An end-to-end test sends hostile values through every parameter and through the field. GitHub Pages does not allow custom
headers, so there the CSP lives in the page and framing cannot be forbidden (`frame-ancestors`); with no login and no
actions, there is nothing to trick a visitor into pressing.

## Structure

```text
bookshelf-demo/
├── blender/            book and wood models (Python)
├── physics/            physics (Rust → WASI, run with Node)
├── scripts/            generate models and mock catalogue
├── demo/               the serverless version, for GitHub Pages
├── e2e/                Playwright tests
└── src/
    ├── routes/         pages and endpoints
    └── lib/
        ├── catalog/    domain: filters, criteria, search, spines
        ├── server/     data access
        ├── components/ interface
        ├── motion/     choreography between shelf, list and book
        ├── shelf3d/    Three.js
        └── styles/     Material 3 Expressive
```

Unit tests sit next to the code. Comments are in Italian, names in English.

## Commands

| Command           | What it does                                              |
| ----------------- | --------------------------------------------------------- |
| `npm run dev`     | Starts locally, only if every check passes                |
| `npm run verify`  | Types, lint, dead code, unit tests                        |
| `npm run ci`      | `verify`, build, size budget, end-to-end tests            |
| `npm run demo`    | Builds the serverless version for GitHub Pages            |
| `npm run model`   | Rebuilds the models (Blender 5.3)                         |
| `npm run physics` | Recomputes the movement table (Rust with `wasm32-wasip1`) |
| `npm run mock`    | Regenerates the mock catalogue                            |

It needs Node 26. Without environment variables it uses the mock catalogue.

## Blocking thresholds

| Area          | Threshold                                                                         |
| ------------- | --------------------------------------------------------------------------------- |
| Types         | `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`                |
| Lint          | ESLint `strictTypeChecked`, Stylelint, Prettier: zero warnings; complexity ≤ 12   |
| Dead code     | knip: zero                                                                        |
| Size          | JS ≤ 220 kB, CSS ≤ 8 kB (brotli)                                                  |
| Accessibility | axe WCAG 2.1 AA; AA titles on their cloth, 3:1 rules                              |
| Security      | CSP `default-src 'none'`, no third-party resources, no cookies, GET and HEAD only |

## Publishing

On every push to `main`, [GitHub Actions](.github/workflows/pages.yml) runs the checks, builds the demo and publishes it
to GitHub Pages. If a check fails, nothing is published.

## Author

[Khova Krishna Pilato](https://github.com/krishnapilato)
