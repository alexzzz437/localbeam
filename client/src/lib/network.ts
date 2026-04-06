export async function detectSubnet(): Promise<string> {
  return new Promise((resolve) => {
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.createDataChannel("");
    const ips: string[] = [];
    pc.onicecandidate = (e) => {
      if (!e.candidate) {
        pc.close();
        const privateIP = ips.find(
          (ip) =>
            ip.startsWith("192.168.") ||
            ip.startsWith("10.") ||
            ip.startsWith("172.")
        );
        if (privateIP) {
          resolve(privateIP.split(".").slice(0, 3).join("."));
        } else {
          resolve(ips[0]?.split(".").slice(0, 3).join(".") ?? "unknown");
        }
      }
      if (e.candidate?.candidate) {
        const match = e.candidate.candidate.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
        if (match) ips.push(match[1]);
      }
    };
    pc.createOffer().then((offer) => pc.setLocalDescription(offer));
    setTimeout(() => { pc.close(); resolve("unknown"); }, 3000);
  });
}

export function generateName(): string {
  const adjectives = ["Swift", "Quiet", "Bright", "Calm", "Bold", "Keen", "Warm", "Cool"];
  const nouns = ["Fox", "Wave", "Beam", "Star", "Leaf", "Hawk", "Tide", "Arc"];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `${adj} ${noun}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
