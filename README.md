# DevArena

A multiplayer classroom web-building game for BSIT classes. Hosts create a timed room with a project brief, then students build in AI prompt mode or a live HTML editor. OpenRouter's free-model router judges submissions when the round ends.

## Setup

1. Install Node.js 20.9 or newer.
2. Copy `.env.example` to `.env.local` and add real credentials:
   - Clerk publishable and secret keys from your Clerk application.
   - A Turso database URL and auth token.
   - An OpenRouter API key. The app uses the `openrouter/free` model router; its free models have changing availability and usage limits.
3. Install dependencies and start the development server:

   ```powershell
   npm install
   npm run dev
   ```

The Turso tables are created automatically when the first API request is made. Open `http://localhost:3000` to create or join an arena.

## Game flow

- The home page is public. Sign in with Clerk to create or join a room.
- Hosts choose Prompt, Manual Code, or Mixed mode, then share the six-character room code.
- The host starts the round. Players build until the timer ends.
- Prompt Mode uses OpenRouter's free-model router and the configured per-player prompt limit. Manual Code Mode uses the in-browser HTML editor with live preview and periodic saves.
- The shared room chat is available to the host and all joined players throughout the game.
- The host's browser runs AI judging after the round. Prompt and Manual players get separate leaderboards; the host configures a 0–100 point deduction (30 by default) for non-winners within each mode.
- Results show the original AI score, any loss deduction, the final score, and sandboxed build previews.
