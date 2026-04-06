const { createServer } = require("http");
const { Server } = require("socket.io");

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

const subnets = new Map();
const peers = new Map();

function getPeersInSubnet(subnet, excludeId) {
  const ids = subnets.get(subnet) || new Set();
  return [...ids]
    .filter((id) => id !== excludeId)
    .map((id) => ({ socketId: id, ...peers.get(id) }))
    .filter(Boolean);
}

io.on("connection", (socket) => {
  console.log("socket connected:", socket.id);

  socket.on("join", ({ subnet, name }) => {
    const peerId = socket.id;
    peers.set(peerId, { subnet, name, peerId });
    if (!subnets.has(subnet)) subnets.set(subnet, new Set());
    subnets.get(subnet).add(peerId);
    socket.join(subnet);
    socket.emit("peers", getPeersInSubnet(subnet, peerId));
    socket.to(subnet).emit("peer-joined", { socketId: peerId, name, peerId });
    console.log(`${name} joined subnet ${subnet}`);
  });

  socket.on("signal", ({ to, data }) => {
    io.to(to).emit("signal", { from: socket.id, data });
  });

  socket.on("disconnect", () => {
    const info = peers.get(socket.id);
    if (info) {
      const { subnet } = info;
      subnets.get(subnet)?.delete(socket.id);
      if (subnets.get(subnet)?.size === 0) subnets.delete(subnet);
      io.to(subnet).emit("peer-left", { socketId: socket.id });
      peers.delete(socket.id);
      console.log(`${info.name} left`);
    }
  });
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Signaling server on :${PORT}`));
