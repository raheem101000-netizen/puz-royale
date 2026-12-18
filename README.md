# Puz Royale

A free browser battle royale: fight bots on your own or create an online room and play your friends.

**Live:** https://battle-royale-4ltk.onrender.com

**Try it:** press PLAY NOW to fight 7 bots instantly, or PLAY ONLINE to create a room and share the code with a friend.

The server runs on Render's free plan, so the first visit after a quiet spell can take about 50 seconds while it wakes up.

## What it is

Puz Royale is a top-down, last-player-standing shooter. You move with WASD, aim with the mouse and click to shoot, while a zone closes in from the edges of a walled arena. Solo matches run entirely in the browser against bots; online matches run on the server so every player sees the same game. There's nothing to sign up for or pay.

## Key features

- **Solo vs 7 bots** – starts the moment you press PLAY NOW, with no server round trips during the match.
- **Bot AI** – bots wander towards you, close in and fire once you're in range, reload when they run low, steer away from walls and run back to the centre when the zone catches them.
- **Shrinking zone** – after 30 seconds the safe area shrinks from all four sides every 12 seconds and damages anyone outside it. It closes completely in the end, so every match finishes.
- **Shooting** – 30-round magazines with manual (R) and automatic reloads, a fire-rate cooldown, a little spread, 25 damage per hit, and bullets that stop at walls.
- **Online rooms** – public rooms in a live room list, or private rooms with a password; join from the list, with a room code or with a share link. Lobby chat, a ready check, and the host can start once at least 2 players are ready. If the host leaves, the next player takes over.
- **Server-authoritative online matches** – the server runs movement, bullets, hits and the zone at about 60 ticks per second; browsers only send their inputs and draw the state they get back, smoothing other players' movement.
- **Fair endings** – a match ends when one player is left. Leaving mid-match counts as being out, and the match waits briefly for everyone from the lobby to arrive before it starts.
- **No accounts, no database** – rooms and matches live in the server's memory.

## Tech stack

- **Frontend:** HTML5 canvas and plain JavaScript, Socket.io client
- **Backend:** Node.js, Express, Socket.io
- **Hosting:** Render (one Node.js web service)

## Architecture

- **Pages** (`web/`) – `home.html` (homepage with a live bot simulation), `index.html` (the solo game), `rooms.html` (online lobby: room list, room detail, chat, ready and start) and `play-mp2.html` (the online match, a renderer for the server's state).
- **Server** – `server.js` serves the pages and handles the match events (join, start, inputs, disconnects). `room-server.js` runs the lobby: creating, listing, joining and leaving rooms, chat, ready and launch. `puz-server.js` is the online game engine: walls, movement, bullets, hits, the zone and the end of a match.

```mermaid
flowchart LR
  H[home.html] --> S1[index.html<br/>solo vs bots<br/>runs in the browser]
  H --> R[rooms.html<br/>online lobby]
  R -- create / join / chat / ready / start --> L[room-server.js<br/>lobby]
  L -- launch --> M[play-mp2.html<br/>online match]
  M -- inputs --> G[puz-server.js<br/>game loop ~60/s]
  G -- game state --> M
```

## My role

I designed, product-managed and built this, and I own the product, design and architecture decisions.

## Run locally

Requirements: Node.js 24 or newer.

```bash
npm install
npm start
```

Then open http://localhost:3000. No environment variables are needed; `PORT` is optional. Open a second browser window to play an online room against yourself.
