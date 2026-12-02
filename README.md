# snakecheck web

**Watch the snakecheck scenarios run against any Battlesnake, live on a real board.**

<p align="center">
  <img src="screenshot.jpg" alt="snakecheck web screenshot" />
</p>

Live at https://snakecheck-web.vercel.app.

This is the live web app for [snakecheck](https://github.com/DavisStanko/snakecheck), a command-line tool that sends fixed tactical positions to a Battlesnake's `/move` endpoint and grades the replies. Enter a snake URL and the page runs the full suite in scenario order, one check at a time, showing each board, the played move, latency, and the verdict as results arrive.

The page uses the same scenario JSON and grading code as the CLI because the CLI is checked out as a git submodule at `snakecheck/`. The Next.js app serves the page; the API routes are Python serverless functions in `api/`. Run results live in page state only: there is no database or account system.

The web version cannot reach a visitor's local or private snake. For that, use the [snakecheck CLI](https://github.com/DavisStanko/snakecheck); it runs the same scenarios and grading locally in under a minute.

## How it works

- `POST /api/snake-info` validates the snake URL, calls `GET` on the snake, and returns its display info.
- `POST /api/check` validates the URL, loads one scenario from the submodule, POSTs the completed scenario payload to `<snakeUrl>/move`, measures latency, and returns the board, expectation, played move, latency, and verdict.
- URL validation resolves every address and rejects private, loopback, link-local, reserved, and cloud metadata ranges before any outbound request. Redirects are not followed. Snake-info requests time out after 5 seconds; checks are given up on at 500 ms. Response bodies are capped at 64 KB.
- Checks run sequentially in scenario order: each request goes out only after the previous result has rendered.
- Head and tail SVGs are vendored under `public/customizations`. A scheduled workflow refreshes them, and names it has not mirrored yet render as the default asset.

## License

This project uses the GPL-3.0 license. See the [LICENSE.md](LICENSE.md) file for details.
