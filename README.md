# snakecheck web demo

**Watch the snakecheck scenarios run against any Battlesnake, live on a real board.**

This is the public web demo for [snakecheck](https://github.com/DavisStanko/snakecheck), a command-line tool that sends fixed tactical positions to a Battlesnake's `/move` endpoint and grades the replies. Enter a snake URL and the page runs a curated demo set (about 40 scenarios) or the full suite, showing each board, the played move, latency, and the verdict as results arrive.

The page uses the same scenario JSON and grading code as the CLI because the CLI is checked out as a git submodule at `snakecheck/`. The Next.js app serves the page; the API routes are Python serverless functions in `api/`. Run results live in page state only: there is no database or account system.

The web version cannot reach a visitor's local snake. If the URL validation rejects an address as local or private, the page explains that the CLI runs the same checks from your machine in under a minute.

## Local development

```bash
git clone --recurse-submodules https://github.com/DavisStanko/snakecheck-web.git
cd snakecheck-web
npm install
npm run dev
```

`npm run dev` starts Next.js on port 3000 and a local Python server for the API routes on port 3001. Open http://localhost:3000.

Other checks:

```bash
npm run typecheck
npm run lint
npm run build
```

## How it works

- `POST /api/snake-info` validates the snake URL, calls `GET` on the snake, and returns its display info.
- `POST /api/check` validates the URL, loads one scenario from the submodule, POSTs the completed scenario payload to `<snakeUrl>/move`, measures latency, and returns the board, expectation, played move, latency, and verdict.
- URL validation resolves every address and rejects private, loopback, link-local, reserved, and cloud metadata ranges before any outbound request. Redirects are not followed. Requests time out after 5 seconds and response bodies are capped at 64 KB.
- The browser runs checks with a concurrency of 8.

## Deployment

The repository is set up for Vercel with the Next.js app and the Python functions in the same project. The Python functions import the pinned `snakecheck/snakecheck.py` from the submodule.

Remaining steps if the Vercel CLI is not available or not signed in:

1. Install the Vercel CLI and sign in: `npm i -g vercel && vercel login`.
2. Link or create the project from this directory: `vercel link` (or `vercel --yes`), then confirm the Python runtime is detected for `api/*.py`.
3. Deploy: `vercel --prod`.
4. In the Vercel project, add the domain `snakecheck.davisstanko.com` and point the DNS record at Vercel as instructed by the dashboard.

## License

This project uses the GPL-3.0 license. See the [LICENSE.md](LICENSE.md) file for details.
