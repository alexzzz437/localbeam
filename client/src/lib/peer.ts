import type { Socket } from "socket.io-client";

const CHUNK_SIZE = 64 * 1024;

export interface IncomingFile {
  name: string;
  size: number;
  type: string;
  peerId: string;
  peerName: string;
  chunks: ArrayBuffer[];
  received: number;
  url?: string;
}

export interface TransferProgress {
  fileId: string;
  fileName: string;
  peerId: string;
  peerName: string;
  progress: number;
  direction: "sending" | "receiving";
  done: boolean;
  url?: string;
}

type ProgressCallback = (transfer: TransferProgress) => void;

export class PeerManager {
  private connections = new Map<string, RTCPeerConnection>();
  private channels = new Map<string, RTCDataChannel>();
  private socket: Socket;
  private onProgress: ProgressCallback;
  private incoming = new Map<string, IncomingFile>();

  constructor(socket: Socket, onProgress: ProgressCallback) {
    this.socket = socket;
    this.onProgress = onProgress;
    this.setupSignaling();
  }

  private setupSignaling() {
    this.socket.on("signal", async ({ from, data }: { from: string; data: any }) => {
      if (data.type === "offer") {
        await this.handleOffer(from, data);
      } else if (data.type === "answer") {
        await this.connections.get(from)?.setRemoteDescription(data);
      } else if (data.candidate) {
        await this.connections.get(from)?.addIceCandidate(data);
      }
    });
  }

  async connectTo(peerId: string): Promise<RTCDataChannel> {
    const pc = this.createPC(peerId);
    const channel = pc.createDataChannel("files", { ordered: true });
    this.channels.set(peerId, channel);
    this.setupChannel(channel, peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.socket.emit("signal", { to: peerId, data: offer });
    return channel;
  }

  private async handleOffer(from: string, offer: RTCSessionDescriptionInit) {
    const pc = this.createPC(from);
    pc.ondatachannel = (e) => {
      this.channels.set(from, e.channel);
      this.setupChannel(e.channel, from);
    };
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.socket.emit("signal", { to: from, data: answer });
  }

  private createPC(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.socket.emit("signal", { to: peerId, data: e.candidate });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.connections.delete(peerId);
        this.channels.delete(peerId);
      }
    };
    this.connections.set(peerId, pc);
    return pc;
  }

  private setupChannel(channel: RTCDataChannel, peerId: string) {
    channel.binaryType = "arraybuffer";
    channel.onmessage = (e) => {
      if (typeof e.data === "string") {
        const meta = JSON.parse(e.data);
        if (meta.type === "file-meta") {
          this.incoming.set(meta.fileId, {name: meta.name,
            size: meta.size,
            type: meta.mimeType,
            peerId,
            peerName: meta.senderName,
            chunks: [],
            received: 0,
          });
        } else if (meta.type === "file-done") {
          const inc = this.incoming.get(meta.fileId);
          if (inc) {
            const blob = new Blob(inc.chunks, { type: inc.type });
            const url = URL.createObjectURL(blob);
            this.onProgress({ fileId: meta.fileId, fileName: inc.name, peerId, peerName: inc.peerName, progress: 1, direction: "receiving", done: true, url });
          }
        }
      } else {
        const active = [...this.incoming.entries()].find(([, v]) => v.received < v.size);
        if (active) {
          const [fileId, inc] = active;
          inc.chunks.push(e.data);
          inc.received += (e.data as ArrayBuffer).byteLength;
          this.onProgress({ fileId, fileName: inc.name, peerId, peerName: inc.peerName, progress: inc.received / inc.size, direction: "receiving", done: false });
        }
      }
    };
  }

  async sendFile(peerId: string, file: File, senderName: string, fileId: string) {
    let channel = this.channels.get(peerId);
    if (!channel || channel.readyState !== "open") {
      channel = await this.connectTo(peerId);
      await new Promise<void>((res) => { channel!.onopen = () => res(); });
    }
    channel.send(JSON.stringify({ type: "file-meta", fileId, name: file.name, size: file.size, mimeType: file.type, senderName }));
    const buffer = await file.arrayBuffer();
    let offset = 0;
    while (offset < buffer.byteLength) {
      const chunk = buffer.slice(offset, offset + CHUNK_SIZE);
      channel.send(chunk);
      offset += chunk.byteLength;
      this.onProgress({ fileId, fileName: file.name, peerId, peerName: "you", progress: offset / buffer.byteLength, direction: "sending", done: false });
      if (channel.bufferedAmount > CHUNK_SIZE * 8) await new Promise((r) => setTimeout(r, 50));
    }
    channel.send(JSON.stringify({ type: "file-done", fileId }));
    this.onProgress({ fileId, fileName: file.name, peerId, peerName: "you", progress: 1, direction: "sending", done: true });
  }

  disconnect() {
    this.connections.forEach((pc: RTCPeerConnection) => pc.close());
    this.connections.clear();
    this.channels.clear();
  }
}