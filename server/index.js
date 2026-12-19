// A11y Arcade server bootstrap: HTTP + Socket.IO wiring, startup and graceful shutdown.
// Game logic lives in ./modes, room lifecycle in ./socket, REST in ./http.
import { createServer } from 'http';
import { Server } from 'socket.io';
import { gameStorage } from './storage.js';
import { corsOptions } from './config.js';
import { createApp } from './http/app.js';
import { bindIo, rooms, roomSweeperInterval, clearRoomTimers } from './rooms.js';
import { registerLobbyHandlers } from './socket/lobby.js';
import { registerSocialHandlers } from './socket/social.js';
import { registerHostControlHandlers } from './socket/hostControls.js';
import { registerGameVoteHandlers } from './socket/gameVote.js';
import { registerBlasterLaunchHandlers } from './socket/blasterLaunch.js';
import { MODE_HANDLER_REGISTRARS } from './modes/index.js';

process.on('uncaughtException', (err) => {
  console.error('Unhandled Exception in Server:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

const app = createApp();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: corsOptions,
  maxHttpBufferSize: 32 * 1024 // game events are tiny; blocks multi-MB payload abuse
});
bindIo(io);

const HANDLER_REGISTRARS = [
  registerLobbyHandlers,
  registerHostControlHandlers,
  registerSocialHandlers,
  registerGameVoteHandlers,
  registerBlasterLaunchHandlers,
  ...MODE_HANDLER_REGISTRARS
];

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);
  for (const register of HANDLER_REGISTRARS) register(socket);
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`🎮 A11y Arcade Server running on port ${PORT}`);
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}. Flushing storage and closing server...`);
  clearInterval(roomSweeperInterval);
  for (const room of rooms.values()) {
    clearRoomTimers(room);
  }
  gameStorage.flush();
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
