const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');

let io;

module.exports = {
  init: (server) => {
    io = socketIo(server, {
      cors: {
        origin: '*', // For development. Should be restricted in production.
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']
      }
    });

    // Authentication Middleware for Sockets
    io.use((socket, next) => {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication error: Token missing'));
      }

      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'supersecretjwtkeyforlocaldev');
        socket.user = decoded; // Attach user payload to socket
        next();
      } catch (err) {
        next(new Error('Authentication error: Invalid token'));
      }
    });

    io.on('connection', (socket) => {
      const uid = (socket.user.userId || socket.user.id || '').toString();
      const orgRoom = (socket.user.orgId || '').toString();
      console.log(`[Socket Connected] User: ${uid}, Org: ${orgRoom}`);

      // Automatically join a room for their organization and personal user room
      if (orgRoom) socket.join(orgRoom);
      if (uid) socket.join(`user:${uid}`);

      socket.on('disconnect', () => {
        console.log(`[Socket Disconnected] User: ${uid}`);
      });
    });

    return io;
  },
  getIo: () => {
    if (!io) {
      throw new Error('Socket.io not initialized!');
    }
    return io;
  }
};
