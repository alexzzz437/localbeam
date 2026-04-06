import { useEffect, useRef, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import { detectSubnet, generateName } from "../lib/network";
import { PeerManager } from "../lib/peer";
import type { TransferProgress } from "../lib/peer";

export interface Peer {
  socketId: string;
  name: string;
  peerId: string;
}

const SIGNAL_URL = import.meta.env.VITE_SIGNAL_URL ?? "http://localhost:3001";

export function useLocalBeam() {
  const [myName, setMyName] = useState(() => {
    const saved = localStorage.getItem("lb-name");
    if (saved) return saved;
    const name = generateName();
    localStorage.setItem("lb-name", name);
    return name;
  });
  const [peers, setPeers] = useState<Peer[]>([]);
  const [transfers, setTransfers] = useState<Map<string, TransferProgress>>(new Map());
  const [connected, setConnected] = useState(false);
  const [subnet, setSubnet] = useState<string>("");

  const socketRef = useRef<Socket | null>(null);
  const peerManagerRef = useRef<PeerManager | null>(null);

  const updateTransfer = useCallback((t: TransferProgress) => {
    setTransfers((prev) => new Map(prev).set(t.fileId, t));
  }, []);

  useEffect(() => {
    const socket = io(SIGNAL_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("connect", async () => {
      setConnected(true);
      const sub = await detectSubnet();
      setSubnet(sub);
      socket.emit("join", { subnet: sub, name: myName });
    });

    socket.on("disconnect", () => setConnected(false));

    socket.on("peers", (peerList: Peer[]) => {
      setPeers(peerList);
    });

    socket.on("peer-joined", (peer: Peer) => {
      setPeers((prev) => [...prev.filter((p) => p.socketId !== peer.socketId), peer]);
    });

    socket.on("peer-left", ({ socketId }: { socketId: string }) => {
      setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
    });

    peerManagerRef.current = new PeerManager(socket, updateTransfer);

    return () => {
      peerManagerRef.current?.disconnect();
      socket.disconnect();
    };
  }, [myName, updateTransfer]);

  const sendFile = useCallback(async (peerId: string, file: File) => {
    const fileId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await peerManagerRef.current?.sendFile(peerId, file, myName, fileId);
  }, [myName]);


return { myName, setMyName, peers, transfers, connected, subnet, sendFile };
}
