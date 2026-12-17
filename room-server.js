'use strict';

// Online lobby: create, list, join and leave rooms, chat, get ready and launch a match.

const rooms = {};
let roomCounter = 0;

function generateRoomId() {
    return 'room_' + (++roomCounter) + '_' + Date.now();
}

function serializeRoom(room) {
    return {
        id: room.id,
        name: room.name,
        open: room.open,
        players: Object.values(room.players).map(p => serializePlayer(p)),
        master: room.master,
        game: room.game
    };
}

function serializePlayer(player) {
    return {
        id: player.id,
        name: player.name,
        color: player.color,
        ready: player.ready,
        master: player.master
    };
}

function setupRoomEvents(io, { onLaunch } = {}) {
    io.on('connection', socket => {
        let currentRoom = null;
        let playerData = null;

        // Create room
        socket.on('room:create', (data) => {
            const roomId = generateRoomId();
            const room = {
                id: roomId,
                name: String(data.name || 'Room ' + roomCounter).slice(0, 24),
                open: data.open !== false,
                password: data.password || null,
                master: socket.id,
                players: {},
                messages: [],
                game: null,
                started: false
            };
            rooms[roomId] = room;

            playerData = {
                id: socket.id,
                name: String(data.player?.name || 'Player').slice(0, 16),
                color: data.player?.color || '#ffffff',
                ready: false,
                master: true
            };
            room.players[socket.id] = playerData;
            currentRoom = room;

            socket.join(roomId);
            socket.emit('room:join', { room: serializeRoom(room), player: serializePlayer(playerData) });
            io.emit('room:open', { room: { id: roomId, name: room.name, open: room.open, players: Object.keys(room.players).length } });
        });

        // Join room
        socket.on('room:join', (data) => {
            if (currentRoom) return socket.emit('room:error', { message: 'Leave your room first' });
            const room = rooms[data.room];
            if (!room) return socket.emit('room:error', { message: 'Room not found' });
            if (room.started) return socket.emit('room:error', { message: 'Game already started' });
            if (!room.open && room.password !== data.password) return socket.emit('room:error', { message: 'Wrong password' });
            if (Object.keys(room.players).length >= 8) return socket.emit('room:error', { message: 'Room is full' });

            playerData = {
                id: socket.id,
                name: String(data.player?.name || 'Player').slice(0, 16),
                color: data.player?.color || '#ff4444',
                ready: false,
                master: false
            };
            room.players[socket.id] = playerData;
            currentRoom = room;

            socket.join(room.id);
            socket.emit('room:join', { room: serializeRoom(room), player: serializePlayer(playerData) });
            io.to(room.id).emit('room:player:join', { player: serializePlayer(playerData) });
            // Everyone already in the room (the host too) gets the new player list right away
            io.to(room.id).emit('room:state', serializeRoom(room));
            io.emit('room:update', { id: room.id, players: Object.keys(room.players).length });
        });

        // Get room list
        socket.on('room:list', () => {
            const list = Object.values(rooms)
                .filter(r => r.open && !r.started)
                .map(r => ({
                    id: r.id,
                    name: r.name,
                    players: Object.keys(r.players).length,
                    open: r.open
                }));
            socket.emit('room:list', { rooms: list });
        });

        // Chat
        socket.on('room:talk', (data) => {
            if (!currentRoom) return;
            const msg = {
                player: playerData ? playerData.name : 'Unknown',
                content: String(data.content || data.message || '').slice(0, 120),
                time: Date.now()
            };
            currentRoom.messages.push(msg);
            if (currentRoom.messages.length > 50) currentRoom.messages.shift();
            io.to(currentRoom.id).emit('room:talk', msg);
        });

        // Ready (free) — the host can start once everyone is ready
        socket.on('room:ready', () => {
            if (!currentRoom || !playerData || currentRoom.started) return;
            playerData.ready = true;
            io.to(currentRoom.id).emit('room:player:ready', { player: serializePlayer(playerData) });
            io.to(currentRoom.id).emit('room:state', serializeRoom(currentRoom));
        });

        // Launch — host starts game
        socket.on('room:launch', () => {
            const room = currentRoom;
            if (!room || room.started) return;
            if (room.master !== socket.id) return;
            const players = Object.values(room.players);
            if (players.length < 2) {
                return socket.emit('room:error', { message: 'Need at least 2 players' });
            }
            if (players.some(p => !p.ready)) {
                return socket.emit('room:error', { message: 'Everyone must be ready' });
            }
            room.started = true;
            if (onLaunch) onLaunch(room.id, players.length);
            io.to(room.id).emit('room:launch:start');
            setTimeout(() => {
                io.to(room.id).emit('room:game:start', {
                    roomId: room.id,
                    players: Object.values(room.players).map(p => serializePlayer(p))
                });
            }, 3000);
        });

        // Leave room
        socket.on('room:leave', () => {
            if (currentRoom) leaveRoom();
        });

        // Disconnect
        socket.on('disconnect', () => {
            if (currentRoom) leaveRoom();
        });

        function leaveRoom() {
            if (!currentRoom) return;
            const room = currentRoom;
            delete room.players[socket.id];
            socket.leave(room.id);
            io.to(room.id).emit('room:player:leave', { player: socket.id });

            if (Object.keys(room.players).length === 0) {
                delete rooms[room.id];
                io.emit('room:close', { id: room.id });
            } else if (room.master === socket.id) {
                room.master = Object.keys(room.players)[0];
                room.players[room.master].master = true;
                io.to(room.id).emit('room:master', { master: room.master });
            }
            io.to(room.id).emit('room:state', serializeRoom(room));
            io.emit('room:update', { id: room.id, players: Object.keys(room.players).length });
            currentRoom = null;
            playerData = null;
        }
    });
}

module.exports = { setupRoomEvents, rooms };
