// In-match voice chat (WebRTC, peer to peer). The server only relays the connection setup.
// MIC: on/off. TEAM: only teammates hear you. ALL: every real player hears you.
import { C2G, G2C } from '/shared/events.js';

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const MAX_PEERS = 10;

export function createVoice({ net, root, me, myTeam, roster }) {
  const humans = roster.filter((r) => r.r && r.i !== me)
    .sort((a, b) => (b.tm === myTeam) - (a.tm === myTeam)).slice(0, MAX_PEERS);
  const peers = new Map(); // index -> { pc, tx, audio, ice, chain }
  let track = null; let toAll = false; let speaker = true; let closed = false; let busy = false;

  const send = (to, d) => net.emit(C2G.VOICE, { to, d });
  const mayHear = (i) => toAll || humans.find((h) => h.i === i)?.tm === myTeam;
  const route = () => {
    for (const [i, p] of peers) p.tx?.sender.replaceTrack(track && mayHear(i) ? track : null).catch(() => {});
  };

  function drop(i) {
    const p = peers.get(i);
    if (!p) return;
    p.pc.close(); p.audio.remove(); peers.delete(i);
  }

  function open(i) {
    drop(i);
    const pc = new RTCPeerConnection(ICE);
    const audio = document.createElement('audio');
    audio.autoplay = true; audio.muted = !speaker; root.append(audio);
    const p = { pc, audio, tx: null, ice: [], chain: Promise.resolve() };
    peers.set(i, p);
    pc.onicecandidate = (e) => { if (e.candidate) send(i, { ice: e.candidate.toJSON() }); };
    pc.ontrack = (e) => { audio.srcObject = new MediaStream([e.track]); audio.play().catch(() => {}); };
    return p;
  }

  async function onSignal({ from, d }) {
    if (closed || !humans.some((h) => h.i === from)) return;
    if (d.hello) {
      // the lower index makes the offer
      if (me < from) {
        if (d.reply && peers.has(from)) return;
        const p = open(from);
        p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' });
        await p.pc.setLocalDescription(await p.pc.createOffer());
        send(from, { sdp: p.pc.localDescription.toJSON() });
        route();
      } else if (!d.reply) send(from, { hello: 1, reply: 1 });
      return;
    }
    const p = d.sdp?.type === 'offer' ? open(from) : peers.get(from);
    if (!p) return;
    p.chain = p.chain.then(async () => {
      if (d.sdp) {
        await p.pc.setRemoteDescription(d.sdp);
        if (d.sdp.type === 'offer') {
          p.tx = p.pc.getTransceivers()[0];
          p.tx.direction = 'sendrecv';
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          send(from, { sdp: p.pc.localDescription.toJSON() });
          route();
        }
        for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c);
      } else if (d.ice) {
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.ice);
        else p.ice.push(d.ice);
      }
    }).catch((e) => console.warn('[voice]', e));
  }

  // ---------- buttons ----------
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:calc(8px + env(safe-area-inset-left,0px));top:36%;display:flex;flex-direction:column;gap:6px;z-index:12;pointer-events:auto';
  const button = (fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = 'padding:7px 9px;border-radius:9px;border:1px solid #fff6;color:#fff;font:700 12px Rajdhani,sans-serif;touch-action:manipulation';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      await fn();
      for (const p of peers.values()) p.audio.play().catch(() => {});
      paint();
    });
    box.append(b);
    return b;
  };
  const stopMic = () => { track?.stop(); track = null; route(); };
  const mic = button(async () => {
    if (track) { stopMic(); return; }
    if (busy) return;
    busy = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (closed) s.getTracks().forEach((t) => t.stop());
      else { track = s.getAudioTracks()[0]; route(); }
    } catch {
      alert('Mic chalu nahi hua. Browser mein mic permission dein (HTTPS zaroori hai).');
    }
    busy = false;
  });
  const channel = button(() => { toAll = !toAll; route(); });
  const spk = button(() => { speaker = !speaker; for (const p of peers.values()) p.audio.muted = !speaker; });
  function paint() {
    mic.textContent = track ? '🎙 MIC ON' : '🎙 MIC OFF';
    mic.style.background = track ? '#1f8f3a' : '#000a';
    channel.textContent = toAll ? '🌐 ALL' : '👥 TEAM';
    channel.style.background = toAll ? '#a8541c' : '#000a';
    spk.textContent = speaker ? '🔊 ON' : '🔇 OFF';
    spk.style.background = '#000a';
  }
  paint();
  root.append(box);

  const off = net.on(G2C.VOICE, (m) => { onSignal(m).catch((e) => console.warn('[voice]', e)); });
  if (window.RTCPeerConnection) for (const h of humans) send(h.i, { hello: 1 });

  return () => {
    closed = true; off(); stopMic();
    for (const i of [...peers.keys()]) drop(i);
    box.remove();
  };
}
