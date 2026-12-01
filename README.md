# DevArena

A multiplayer classroom web-building game for BSIT classes. Hosts create a timed room with a project brief, then students build in AI prompt mode or a live HTML editor. OpenRouter's free-model router judges submissions when the round ends.

## Setup

1. Install Node.js 20.9 or newer.
2. Copy `.env.example` to `.env.local` and add real credentials:
   - Clerk publishable and secret keys from your Clerk application.
   - A Turso database URL and auth token.
   - An OpenRouter API key. Prompt generation randomly selects from lightweight free coding models and falls back through the remaining models to `openrouter/free`; outputs are capped at 2,400 tokens to reduce generation time. Judging uses the `openrouter/free` model router. `OPENROUTER_BUILDER_MODELS` optionally overrides the generation pool with comma-separated `:free` model IDs.
3. Install dependencies and start the development server:

   ```powershell
   npm install
   npm run dev
   ```

The Turso tables are created automatically when the first API request is made. Open `http://localhost:3000` to create or join an arena.

## Game flow

- The home page is public. Sign in with Clerk to create or join a room.
- Hosts choose Prompt or Manual Code mode, set a room to Public or Private, and share the six-character room code. Public room codes appear in the lobby list; private rooms are listed without their code and require the host to share it.
- The host starts the round. Players build until the timer ends.
- Prompt Mode uses the configured OpenRouter free-model pool and the per-player prompt limit. Provider routing prioritizes throughput, responses have a 2,400-token output cap, and previews update once useful HTML arrives rather than reloading the iframe for every stream chunk. Manual Code Mode uses the in-browser HTML editor with a short live-preview debounce and periodic saves.
- The shared room chat is available to the host and all joined players throughout the game.
- The host's browser runs AI judging after the round. Prompt and Manual players get separate leaderboards; the host configures a 0–100 point deduction (30 by default) for non-winners within each mode.
- Results show the original AI score, any loss deduction, the final score, and sandboxed build previews.
