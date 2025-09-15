const http = require("http");
const socketIo = require("socket.io");

const server = http.createServer();
const io = socketIo(server);

// Map untuk menyimpan public key user
const users = new Map();

io.on("connection", (socket) => {
  console.log(`Client ${socket.id} connected`);

  // kirim data public key user yang sudah ada ke client baru
  socket.emit("init", Array.from(users.entries()));

  // register public key baru
  socket.on("registerPublicKey", (data) => {
    const { username, publicKey } = data;
    users.set(username, publicKey);
    console.log(`${username} registered with public key.`);

    // broadcast user baru ke semua client
    io.emit("newUser", { username, publicKey });
  });

  // relay pesan ke semua client
  socket.on("message", (data) => {
    io.emit("message", data);
  });

  socket.on("disconnect", () => {
    console.log(`Client ${socket.id} disconnected`);
  });
});

const port = 3000;
server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
