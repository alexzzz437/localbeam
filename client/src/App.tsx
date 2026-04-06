import { useState, useRef, useCallback } from "react";
import { useLocalBeam } from "./hooks/useLocalBeam";
import type { Peer } from "./hooks/useLocalBeam";
import type { TransferProgress } from "./lib/peer";
import "./index.css";

function PeerCard({ peer, onSend }: { peer: Peer; onSend: (peerId: string, file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) onSend(peer.socketId, file);
  }, [onSend, peer.socketId]);

  const initials = peer.name.split(" ").map((w) => w[0]).join("").toUpperCase();

  return (
    <div
      className={`peer-card ${dragging ? "dragging" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
    >
      <div className="peer-avatar">{initials}</div>
      <div className="peer-name">{peer.name}</div>
      <div className="peer-hint">Drop file or click to send</div>
      <input ref={inputRef} type="file" style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSend(peer.socketId, file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function TransferItem({ t }: { t: TransferProgress }) {
  const pct = Math.round(t.progress * 100);
  return (
    <div className={`transfer-item ${t.done ? "done" : ""}`}>
      <div className="transfer-meta">
        <span className="transfer-name">{t.fileName}</span>
        <span className="transfer-dir">
          {t.direction === "sending" ? `→ ${t.peerName}` : `← ${t.peerName}`}
        </span>
      </div>
      <div className="transfer-bar-wrap">
        <div className="transfer-bar" style={{ width: `${pct}%` }} />
      </div>
      <div className="transfer-footer">
        <span>{pct}%</span>
        {t.done && t.url && <a href={t.url} download={t.fileName} className="download-btn">Save ↓</a>}
        {t.done && t.direction === "sending" && <span className="sent-badge">Sent ✓</span>}
      </div>
    </div>
  );
}

function NameEditor({ name, onChange }: { name: string; onChange: (n: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) {
      onChange(trimmed);
      localStorage.setItem("lb-name", trimmed);
    } else {
      setDraft(name);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="name-input"
        value={draft}
        autoFocus
        maxLength={24}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(name); setEditing(false); } }}
      />
    );
  }

  return (
    <button className="name-btn" onClick={() => { setDraft(name); setEditing(true); }}>
      {name} <span className="name-edit-icon">✎</span>
    </button>
  );
}

export default function App() {
  const { myName, setMyName, peers, transfers, connected, subnet, sendFile } = useLocalBeam();
  const transferList = [...transfers.values()].reverse();

  return (
    <div className="app">
      <header className="header">
        <div className="logo">
          <span className="logo-icon">⬡</span>
          <span className="logo-text">LocalBeam</span>
        </div>
        <div className="status-row">
          <span className={`dot ${connected ? "online" : "offline"}`} />
          <NameEditor name={myName} onChange={setMyName} />
          <span className="status-text">· {peers.length} peer{peers.length !== 1 ? "s" : ""} nearby</span>
          {subnet && subnet !== "unknown" && <span className="subnet-badge">{subnet}.x</span>}
        </div>
      </header>

      <main className="main">
        <section className="peers-section">
          {peers.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">◎</div>
              <p>Waiting for others to join your network…</p>
              <p className="empty-sub">Open this page on another device on the same WiFi</p>
            </div>
          ) : (
            <div className="peers-grid">
              {peers.map((p) => <PeerCard key={p.socketId} peer={p} onSend={sendFile} />)}
            </div>
          )}
        </section>

        {transferList.length > 0 && (
          <section className="transfers-section">
            <h2 className="section-title">Transfers</h2>
            <div className="transfers-list">
              {transferList.map((t) => <TransferItem key={t.fileId} t={t} />)}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}