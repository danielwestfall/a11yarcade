// Tangle Town push-to-talk voice: peer-to-peer WebRTC audio, signaled through the game server.
// The server says who may hear you (speakTo) and whom you may hear (hearFrom); this hook enforces
// both sides: your mic is only sent to speakTo while you hold Talk, and everyone else's voice is
// silent unless they are in hearFrom. Voices are panned toward where the speaker stands.
// Optional live captions use the browser's speech recognition where it exists.
import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export function useTownVoice(socket) {
  const [joined, setJoined] = useState(false);
  const [talking, setTalkingState] = useState(false);
  const [lists, setLists] = useState({ canSpeak: false, speakTo: [], hearFrom: [] });
  const [error, setError] = useState('');
  const [captionOn, setCaptionOn] = useState(Boolean(SpeechRec));
  const [peerCount, setPeerCount] = useState(0);

  const r = useRef({ pcs: new Map(), mic: null, ctx: null, ice: [], lists: { canSpeak: false, speakTo: [], hearFrom: [] }, talking: false, positions: new Map(), me: null, rec: null, captionOn: Boolean(SpeechRec) });

  const gate = useCallback(() => {
    const st = r.current;
    const track = st.mic?.getAudioTracks()[0] || null;
    for (const [id, peer] of st.pcs) {
      const send = st.talking && st.lists.canSpeak && st.lists.speakTo.includes(id);
      if (peer.sender && peer.sending !== send) {
        peer.sending = send;
        peer.sender.replaceTrack(send ? track : null).catch(() => {});
      }
      if (peer.gain && st.ctx) {
        const hear = st.lists.hearFrom.includes(id);
        const pos = st.positions.get(id);
        let vol = hear ? 1 : 0;
        let pan = 0;
        if (hear && pos && st.me) {
          const dx = pos.x - st.me.x;
          const d = Math.max(Math.abs(dx), Math.abs(pos.y - st.me.y));
          vol = Math.max(0.25, 1 - d / 8);
          pan = Math.max(-1, Math.min(1, dx / 6));
        }
        peer.gain.gain.setTargetAtTime(vol, st.ctx.currentTime, 0.05);
        if (peer.panner) peer.panner.pan.setTargetAtTime(pan, st.ctx.currentTime, 0.05);
      }
    }
  }, []);

  const closePeer = useCallback((id) => {
    const peer = r.current.pcs.get(id);
    if (!peer) return;
    try { peer.pc.close(); } catch { /* ignore */ }
    try { peer.el?.remove(); } catch { /* ignore */ }
    r.current.pcs.delete(id);
    setPeerCount(r.current.pcs.size);
  }, []);

  const makePeer = useCallback((id, initiator) => {
    const st = r.current;
    if (st.pcs.has(id)) return st.pcs.get(id);
    const pc = new RTCPeerConnection({ iceServers: st.ice });
    const peer = { pc, sender: null, sending: false, gain: null, panner: null, el: null, pending: [] };
    st.pcs.set(id, peer);
    setPeerCount(st.pcs.size);
    pc.onicecandidate = (e) => { if (e.candidate) socket.emit('tt-voice-signal', { to: id, data: { candidate: e.candidate.toJSON() } }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      // Chrome only feeds WebAudio from a remote stream that is also attached to a media element
      const el = new Audio();
      el.muted = true;
      el.srcObject = stream;
      el.play().catch(() => {});
      peer.el = el;
      if (!st.ctx) st.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = st.ctx.createMediaStreamSource(stream);
      peer.gain = st.ctx.createGain();
      peer.gain.gain.value = 0;
      peer.panner = st.ctx.createStereoPanner ? st.ctx.createStereoPanner() : null;
      src.connect(peer.gain);
      if (peer.panner) { peer.gain.connect(peer.panner); peer.panner.connect(st.ctx.destination); } else peer.gain.connect(st.ctx.destination);
      gate();
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') closePeer(id); };
    if (initiator) {
      const tr = pc.addTransceiver('audio', { direction: 'sendrecv' });
      peer.sender = tr.sender;
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => socket.emit('tt-voice-signal', { to: id, data: { sdp: pc.localDescription.toJSON() } }))
        .catch(() => setError('Could not start voice with one player.'));
    }
    return peer;
  }, [socket, gate, closePeer]);

  // Signaling and the server's who-hears-whom lists
  useEffect(() => {
    if (!socket) return undefined;
    const onSignal = async ({ from, data }) => {
      const st = r.current;
      if (!st.mic) return;
      const peer = st.pcs.get(from) || makePeer(from, false);
      const pc = peer.pc;
      try {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          if (data.sdp.type === 'offer') {
            const tr = pc.getTransceivers()[0];
            if (tr) { tr.direction = 'sendrecv'; peer.sender = tr.sender; }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('tt-voice-signal', { to: from, data: { sdp: pc.localDescription.toJSON() } });
          }
          for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
          gate();
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
          else peer.pending.push(data.candidate);
        }
      } catch { setError('Voice hit a connection problem with one player.'); }
    };
    const onPeer = ({ id, joined: j }) => {
      if (!r.current.mic) return;
      if (j) makePeer(id, socket.id < id);
      else closePeer(id);
    };
    const onLists = (l) => { r.current.lists = l; setLists(l); gate(); };
    socket.on('tt-voice-signal', onSignal);
    socket.on('tt-voice-peer', onPeer);
    socket.on('tt-voice-lists', onLists);
    return () => { socket.off('tt-voice-signal', onSignal); socket.off('tt-voice-peer', onPeer); socket.off('tt-voice-lists', onLists); };
  }, [socket, makePeer, closePeer, gate]);

  const join = useCallback(async () => {
    setError('');
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      r.current.mic = mic;
    } catch {
      setError('Microphone access was blocked, so voice is off. You can still use text chat and quick phrases.');
      return false;
    }
    const res = await new Promise((resolve) => socket.emit('tt-voice-join', {}, (x) => resolve(x || {})));
    if (!res.success) { setError(res.error || 'Voice is not available.'); return false; }
    r.current.ice = res.iceServers || [];
    for (const id of res.peers || []) makePeer(id, socket.id < id);
    setJoined(true);
    return true;
  }, [socket, makePeer]);

  const stopCaptions = () => {
    const st = r.current;
    if (st.rec) { try { st.rec.onend = null; st.rec.stop(); } catch { /* ignore */ } st.rec = null; }
  };

  const startCaptions = useCallback(() => {
    const st = r.current;
    if (!SpeechRec || !st.captionOn || st.rec) return;
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (e.results[i].isFinal) {
          const text = e.results[i][0].transcript.trim();
          if (text) socket.emit('tt-voice-caption', { text });
        }
      }
    };
    // Recognition stops by itself after a pause; restart it while Talk is still held
    rec.onend = () => { st.rec = null; if (st.talking) { try { rec.start(); st.rec = rec; } catch { /* ignore */ } } };
    try { rec.start(); st.rec = rec; } catch { /* ignore */ }
  }, [socket]);

  const setTalking = useCallback((on) => {
    const st = r.current;
    if (!st.mic) return;
    st.talking = on;
    setTalkingState(on);
    if (st.ctx?.state === 'suspended') st.ctx.resume();
    gate();
    if (on && st.lists.canSpeak) startCaptions(); else stopCaptions();
  }, [gate, startCaptions]);

  const leave = useCallback(() => {
    const st = r.current;
    stopCaptions();
    for (const id of [...st.pcs.keys()]) closePeer(id);
    st.mic?.getTracks().forEach((t) => t.stop());
    st.mic = null;
    st.talking = false;
    setTalkingState(false);
    setJoined(false);
    socket?.emit('tt-voice-leave');
  }, [socket, closePeer]);

  useEffect(() => () => leave(), [leave]);

  // Keep voices placed where speakers stand
  const setPositions = useCallback((me, others) => {
    const st = r.current;
    st.me = me;
    st.positions = new Map((others || []).map((o) => [o.id, o]));
    gate();
  }, [gate]);

  const toggleCaptions = (on) => { r.current.captionOn = on; setCaptionOn(on); if (!on) stopCaptions(); };

  return { joined, join, leave, talking, setTalking, lists, error, captionOn, toggleCaptions, captionsSupported: Boolean(SpeechRec), peerCount, setPositions };
}
