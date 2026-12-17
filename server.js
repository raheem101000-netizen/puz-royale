'use strict';
process.chdir(__dirname);
const express = require('express');
const http = require('http');
const path = require('path');
const { Server: IOServer } = require('socket.io');
const puz = require('./puz-server');
const roomServer = require('./room-server');

const app = express();
const server = http.createServer(app);
const io = new IOServer(server);

const page = file => (req, res) => res.sendFile(path.join(__dirname, 'web', file));

app.get('/', page('home.html'));
app.get('/play', page('index.html'));
app.get('/puz', page('index.html'));
app.get('/rooms', page('rooms.html'));
app.get('/play-mp2', page('play-mp2.html'));
app.get('/favicon.ico', page('favicon.svg'));
app.use(express.static(path.join(__dirname, 'web')));

// ── Online matches ───────────────────────────────────────────────────────────
// The lobby (room-server) says how many players were in the room at launch,
// so a match starts once they have all arrived, or after a short wait.
const expected = {};      // roomId -> players launched from the lobby
const startTimers = {};   // roomId -> fallback start timer
const START_WAIT_MS = 5000;

roomServer.setupRoomEvents(io, {
    onLaunch(roomId, playerCount) { expected[roomId] = playerCount; }
});

function humansIn(room) {
    return Object.values(room.players).filter(p => !p.isBot && !p.left);
}

function startMatch(roomId) {
    const room = puz.puzRooms[roomId];
    clearTimeout(startTimers[roomId]);
    delete startTimers[roomId];
    if (!room || room.active || room.finished || humansIn(room).length === 0) return;
    puz.startPuzRoom(room, io);
    io.to(roomId).emit('puz:started', { walls: room.walls });
}

function tryStart(roomId) {
    const room = puz.puzRooms[roomId];
    if (!room || room.active || room.finished) return;
    if (humansIn(room).length >= (expected[roomId] || 1)) return startMatch(roomId);
    if (!startTimers[roomId]) startTimers[roomId] = setTimeout(() => startMatch(roomId), START_WAIT_MS);
}

function closeRoom(roomId) {
    const room = puz.puzRooms[roomId];
    if (room) puz.stopPuzRoom(room);
    clearTimeout(startTimers[roomId]);
    delete startTimers[roomId];
    delete expected[roomId];
    delete puz.puzRooms[roomId];
}

io.on('connection', (socket) => {
    socket.on('puz:join', ({ roomId, name, color } = {}) => {
        if (typeof roomId !== 'string' || !roomId) return;
        const room = puz.puzRooms[roomId] || puz.createPuzRoom(roomId);
        if (room.active || room.finished) return socket.emit('puz:full');
        socket.join(roomId);
        puz.addHumanPlayer(room, socket.id, String(name || 'Player').slice(0, 16), color);
        const humans = humansIn(room);
        io.to(roomId).emit('puz:lobby', {
            players: humans.map(p => ({ id: p.id, name: p.name, color: p.color })),
            hostId: humans[0].id
        });
        if (room.startRequested) tryStart(roomId);
    });

    socket.on('puz:start', ({ roomId } = {}) => {
        const room = puz.puzRooms[roomId];
        if (!room || !room.players[socket.id]) return;
        room.startRequested = true;
        tryStart(roomId);
    });

    socket.on('puz:input', ({ roomId, input } = {}) => {
        const room = puz.puzRooms[roomId];
        if (!room || !room.players[socket.id] || !input) return;
        room.players[socket.id].input = input;
    });

    socket.on('disconnect', () => {
        Object.entries(puz.puzRooms).forEach(([roomId, room]) => {
            const p = room.players[socket.id];
            if (!p || p.left) return;
            if (room.active || room.finished) {
                // Leaving a running match counts as being out; they still count in the total
                p.left = true;
                if (p.alive) { p.alive = false; room.aliveCount--; }
            } else {
                delete room.players[socket.id];
                room.aliveCount--;
            }
            if (humansIn(room).length === 0) return closeRoom(roomId);
            if (room.active) puz.checkWinner(room, io);
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Puz Royale listening on port ' + PORT));
