import React, { useState, useEffect, useRef, Suspense } from 'react';
import { io } from 'socket.io-client';
import { fireConfetti } from '../utils/confetti';
import { useFocusTrap } from '../utils/useFocusTrap';
import ErrorBoundary from './ErrorBoundary';
import QRCode from 'qrcode';
import { soundManager } from '../utils/sound';
import { getSocketUrl } from '../utils/api';

import TauntNotificationToast from './TauntNotificationToast';
import CelebrationBroadcastOverlay from './CelebrationBroadcastOverlay';
import HowToPlayModal from './HowToPlayModal';
import LobbyVoteModal from './live/LobbyVoteModal';
import { recordAchievement } from '../utils/learnerProfile';
import { getAllSections, getAllSubjects, getFilteredQuestions } from '../utils/questionBanks';
import { MODE_COMPONENTS, MODE_LOADERS } from './live/liveModes';
import CabinetMountedSignal from './live/CabinetMountedSignal';
import HostInGameHeader from './live/HostInGameHeader';
import HostSettingsModal from './live/HostSettingsModal';
import StopHostingConfirmModal from './live/StopHostingConfirmModal';
import LiveSetupView from './live/LiveSetupView';
import HostLobbyView from './live/HostLobbyView';
import HostQuestionScreen from './live/HostQuestionScreen';
import HostRevealScreen from './live/HostRevealScreen';
import HostLeaderboardScreen from './live/HostLeaderboardScreen';
import HostPodiumScreen from './live/HostPodiumScreen';
import PlayerJoinForm from './live/PlayerJoinForm';
import PlayerLobbyScreen from './live/PlayerLobbyScreen';
import BlasterLaunchCard from './live/BlasterLaunchCard';
import PlayerAnswerPad from './live/PlayerAnswerPad';
import PlayerSubmittedScreen from './live/PlayerSubmittedScreen';
import PlayerRoundResult from './live/PlayerRoundResult';
import PlayerPodiumScreen from './live/PlayerPodiumScreen';

export default function LiveMode() {
  const [role, setRole] = useState(null); // null, 'HOST', 'PLAYER'
  const [gameMode, setGameMode] = useState('HOT_POTATO'); // 'HOT_POTATO', 'GRAND_PRIX', etc.
  const gameModeRef = useRef(gameMode);
  useEffect(() => {
    gameModeRef.current = gameMode;
  }, [gameMode]);
  const settingsModalRef = useRef(null);
  const stopModalRef = useRef(null);
  const [socket, setSocket] = useState(null);

  // Host State
  const [roomPin, setRoomPin] = useState('');
  const [roomSettings, setRoomSettings] = useState(null);
  const [hostSettings, setHostSettings] = useState({
    gameMode: 'HOT_POTATO',
    timeLimit: 20,
    questionCount: 10,
    domain: 'all',
    certTrack: 'all', // 'all', 'cpacc', 'was'
    filterType: 'domain', // 'domain', 'sections', 'subjects'
    selectedSections: [],
    selectedSubjects: [],
    blunderPenalty: true,
    targetDistance: 100,
    bossHealEvents: false,
    ttWorld: 'both'
  });
  const [players, setPlayers] = useState([]);
  const [hostGameState, setHostGameState] = useState('LOBBY'); // LOBBY, QUESTION, REVEAL, LEADERBOARD, PODIUM
  const [currentQuestionData, setCurrentQuestionData] = useState(null);
  const [timerLeft, setTimerLeft] = useState(20);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [roundResults, setRoundResults] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [podiumData, setPodiumData] = useState([]);
  const [matchInsights, setMatchInsights] = useState(null);
  const [discussionSpotlight, setDiscussionSpotlight] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showStopHostingConfirm, setShowStopHostingConfirm] = useState(false);

  // Player State
  const [playerPinInput, setPlayerPinInput] = useState('');
  const [playerNickname, setPlayerNickname] = useState('');
  const [userPasscode, setUserPasscode] = useState('');
  const [playerAvatar, setPlayerAvatar] = useState('🐱');
  const [playerHeldCerts, setPlayerHeldCerts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('a11yarcade_held_certs') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [playerState, setPlayerState] = useState('JOIN_FORM'); // JOIN_FORM, LOBBY, QUESTION, SUBMITTED, REVEAL, PODIUM
  const [playerRoundFeedback, setPlayerRoundFeedback] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isAutoFilledPin, setIsAutoFilledPin] = useState(false);

  // Leaderless Play-Along, How-to-Play Guides, Anonymous Group Vote & Certification Bounty Toasts
  const [hostAnsweredChoice, setHostAnsweredChoice] = useState(null);
  const [autoAdvanceSeconds, setAutoAdvanceSeconds] = useState(0);
  const [guideMode, setGuideMode] = useState(null);
  const [voteState, setVoteState] = useState(null);
  const [voteWinner, setVoteWinner] = useState(null);
  const [showVoteModal, setShowVoteModal] = useState(false);
  const [myVote, setMyVote] = useState(null);
  const [bountyToast, setBountyToast] = useState(null);

  const togglePlayerHeldCert = (cert) => {
    soundManager.playClick();
    setPlayerHeldCerts((prev) => {
      const next = prev.includes(cert) ? prev.filter((c) => c !== cert) : [...prev, cert];
      try { localStorage.setItem('a11yarcade_held_certs', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // Screen reader announcer
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [blasterCode, setBlasterCode] = useState(null);
  const [blasterBusy, setBlasterBusy] = useState(false);

  // Live Taunts & Winner Celebration Overlays
  const [activeTaunt, setActiveTaunt] = useState(null);
  const [activeCelebration, setActiveCelebration] = useState(null);

  // Load saved player credentials from localStorage (Option B)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('a11yarcade_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.nickname) setPlayerNickname(parsed.nickname);
        if (parsed.avatar) setPlayerAvatar(parsed.avatar);
      }
    } catch (err) {
      console.error('Error reading localStorage user profile:', err);
    }
  }, []);

  // Check URL query parameters for ?pin=ABCD to auto-route to Player Join with PIN pre-filled
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const pinParam = params.get('pin');
      if (pinParam && pinParam.trim()) {
        const cleanPin = pinParam.trim().toUpperCase();
        setPlayerPinInput(cleanPin);
        setRole('PLAYER');
        setIsAutoFilledPin(true);
        setLiveAnnouncement(`Room PIN ${cleanPin} loaded from link. Enter your nickname to join!`);
      }
    } catch (err) {
      console.error('Error reading URL params:', err);
    }
  }, []);

  // Generate QR code data URL whenever roomPin is updated in Host mode
  useEffect(() => {
    if (roomPin) {
      const joinUrl = `${window.location.origin}/?pin=${roomPin}`;
      QRCode.toDataURL(joinUrl, {
        width: 220,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff'
        }
      })
        .then((url) => {
          setQrDataUrl(url);
        })
        .catch((err) => {
          console.error('Failed to generate QR Code:', err);
        });
    } else {
      setQrDataUrl('');
    }
  }, [roomPin]);

  // Copy sharable invite link to clipboard
  const handleCopyInviteLink = async () => {
    if (!roomPin) return;
    const joinUrl = `${window.location.origin}/?pin=${roomPin}`;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      soundManager.playClick();
      setLiveAnnouncement('Invite link copied to clipboard!');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      console.error('Failed to copy invite link:', err);
    }
  };

  // Initialize Socket.io
  useEffect(() => {
    // In dev, Vite proxies /socket.io to http://localhost:3001
    const newSocket = io(getSocketUrl(), {
      reconnectionAttempts: 5,
      timeout: 10000
    });

    newSocket.on('connect', () => {
      console.log('Connected to game server:', newSocket.id);
    });

    newSocket.on('disconnect', () => {
      console.log('Disconnected from game server');
    });

    // Host & Shared Events
    newSocket.on('player-list-update', (updatedPlayers) => {
      setPlayers(updatedPlayers);
      if (updatedPlayers.length > 0) {
        soundManager.playClick();
      }
    });

    newSocket.on('question-started', (data) => {
      setCurrentQuestionData(data);
      setTimerLeft(data.timeLimit);
      setAnsweredCount(0);
      setRoundResults(null);
      setPlayerRoundFeedback(null);
      setHostAnsweredChoice(null);
      setAutoAdvanceSeconds(0);

      soundManager.playTick(1);
      setLiveAnnouncement(`New question: ${data.question.question}`);

      setHostGameState('QUESTION');
      setPlayerState('QUESTION');
    });

    newSocket.on('timer-tick', ({ timeLeft }) => {
      setTimerLeft(timeLeft);
      if (gameModeRef.current === 'CLASSIC' && timeLeft <= 5 && timeLeft > 0) {
        soundManager.playTick(2); // urgent tick
        if (timeLeft === 5) {
          setLiveAnnouncement('5 seconds remaining!');
        }
      }
    });

    newSocket.on('answer-submitted-count', ({ answeredCount }) => {
      setAnsweredCount(answeredCount);
    });

    newSocket.on('round-revealed', (results) => {
      setRoundResults(results);
      setLeaderboard(results.leaderboard);
      setHostGameState('REVEAL');
      setPlayerState('REVEAL');

      // Check player outcome
      if (newSocket.id) {
        const myResult = results.leaderboard.find(p => p.id === newSocket.id);
        if (myResult) {
          setPlayerRoundFeedback(myResult);
          if (myResult.roundCorrect) {
            soundManager.playCoachFeedback(true);
            setLiveAnnouncement(`Correct! You earned ${myResult.roundPoints} points. Total: ${myResult.score}.`);
          } else {
            soundManager.playCoachFeedback(false);
            setLiveAnnouncement(`Incorrect. The correct answer was ${results.correctChoiceId}. Total: ${myResult.score}.`);
          }
        }
      }
    });

    newSocket.on('show-leaderboard', ({ leaderboard }) => {
      setLeaderboard(leaderboard);
      setHostGameState('LEADERBOARD');
    });

    newSocket.on('game-finished', ({ podium, allPlayers, matchInsights: insights, giantSlayerIds = [], crownDefendedIds = [] }) => {
      setPodiumData(podium);
      setLeaderboard(allPlayers);
      setMatchInsights(insights || null);
      setAutoAdvanceSeconds(0);
      setHostGameState('PODIUM');
      setPlayerState('PODIUM');

      if (newSocket.id && giantSlayerIds.includes(newSocket.id)) {
        recordAchievement('GIANT_SLAYER');
      }
      if (newSocket.id && crownDefendedIds.includes(newSocket.id)) {
        recordAchievement('CROWN_DEFENDED');
      }

      if (gameModeRef.current === 'CLASSIC') {
        soundManager.playFanfare();
        fireConfetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 }
        });
      }
    });

    newSocket.on('blaster-launched', ({ code } = {}) => {
      if (typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code)) setBlasterCode(code);
    });
    newSocket.on('blaster-ended', () => setBlasterCode(null));

    newSocket.on('game-mode-changed', ({ gameMode: newMode }) => {
      setGameMode(newMode);
      setHostSettings((prev) => ({ ...prev, gameMode: newMode }));
      soundManager.playClick();
      setLiveAnnouncement(`Host switched arcade cartridge to ${newMode}`);
    });

    newSocket.on('room-settings-updated', ({ settings, gameMode: newMode, questionCount }) => {
      if (settings) {
        setRoomSettings(settings);
        setHostSettings((prev) => ({ ...prev, ...settings }));
        if (settings.timeLimit !== undefined) {
          setTimerLeft(settings.timeLimit);
        }
      }
      if (newMode) setGameMode(newMode);
      soundManager.playClick();
      setLiveAnnouncement(`Host updated match settings: ${questionCount || ''} questions, ${settings?.timeLimit ? settings.timeLimit + 's' : 'untimed'}.`);
    });

    newSocket.on('room-returned-to-lobby', ({ settings, gameMode: newMode, players: updatedPlayers }) => {
      setHostGameState('LOBBY');
      setPlayerState('LOBBY');
      setCurrentQuestionData(null);
      setRoundResults(null);
      if (settings) {
        setRoomSettings(settings);
        setHostSettings((prev) => ({ ...prev, ...settings }));
        setTimerLeft(settings.timeLimit || 20);
      }
      if (newMode) setGameMode(newMode);
      if (updatedPlayers) setPlayers(updatedPlayers);
      soundManager.playClick();
      setLiveAnnouncement('Match paused by host and squad returned to Lobby.');
    });

    newSocket.on('host-reconnecting', ({ graceSeconds = 30 } = {}) => {
      setLiveAnnouncement(`Host connection interrupted. Waiting up to ${graceSeconds} seconds for Host to reconnect...`);
      setErrorMessage(`Host connection interrupted — waiting up to ${graceSeconds}s for Host to return...`);
    });

    newSocket.on('host-reconnected', () => {
      setErrorMessage('');
      setLiveAnnouncement('Host reconnected! Match continuing.');
    });

    newSocket.on('host-disconnected', () => {
      try {
        sessionStorage.removeItem('a11yarcade_host_session');
        sessionStorage.removeItem('a11yarcade_player_session');
      } catch { /* ignore */ }
      resetToModeSelection();
      setErrorMessage('The Host has ended the game session.');
      setLiveAnnouncement('The Host has ended the game session.');
    });

    // Auto-reclaim host room or auto-rejoin player session on socket reconnect
    newSocket.on('connect', () => {
      try {
        const hostRaw = sessionStorage.getItem('a11yarcade_host_session');
        if (hostRaw) {
          const { pin, hostToken } = JSON.parse(hostRaw);
          if (pin && hostToken) {
            newSocket.emit('reclaim-host', { pin, hostToken }, (res) => {
              if (res?.success) {
                setRoomPin(res.pin);
                setGameMode(res.gameMode || 'CLASSIC');
                if (res.settings) setRoomSettings(res.settings);
                if (res.players) setPlayers(res.players);
                setRole('HOST');
                setHostGameState(
                  res.status === 'LOBBY'
                    ? 'LOBBY'
                    : (res.gameMode === 'CLASSIC' ? (res.status || 'QUESTION') : 'IN_GAME')
                );
                setErrorMessage('');
                setLiveAnnouncement(`Reconnected as Host for room ${res.pin}.`);
              } else {
                sessionStorage.removeItem('a11yarcade_host_session');
              }
            });
            return;
          }
        }
        const playerRaw = sessionStorage.getItem('a11yarcade_player_session');
        if (playerRaw) {
          const saved = JSON.parse(playerRaw);
          if (saved?.pin && saved?.nickname) {
            newSocket.emit('join-room', saved, (res) => {
              if (res?.success) {
                setRole('PLAYER');
                setRoomPin(saved.pin);
                setGameMode(res.gameMode || 'CLASSIC');
                if (res.roomSettings) setRoomSettings(res.roomSettings);
                setPlayerState(res.reconnected ? 'QUESTION' : 'LOBBY');
                setErrorMessage('');
                setLiveAnnouncement(`Reconnected to room ${saved.pin} as ${res.player?.nickname || saved.nickname}.`);
                if (res.rejoinToken) sessionStorage.setItem('a11yarcade_player_session', JSON.stringify({ ...saved, rejoinToken: res.rejoinToken }));
              } else {
                sessionStorage.removeItem('a11yarcade_player_session');
              }
            });
          }
        }
      } catch { /* ignore sessionStorage errors */ }
    });

    // Room-wide taunts & winner celebration soundboard events (toasts handle their own aria-live announcements)
    newSocket.on('player-taunted', (data) => {
      setActiveTaunt(data);
    });

    newSocket.on('winner-celebration-fx', (data) => {
      setActiveCelebration(data);
    });

    // Leaderless Play-Along auto-advance countdown
    newSocket.on('auto-advance-countdown', ({ seconds }) => {
      setAutoAdvanceSeconds(Number(seconds) || 0);
    });

    // Certification Bounty live toast & unlockables across all head-to-head modes
    newSocket.on('bounty-claimed', (data) => {
      setBountyToast(data);
      soundManager.playCorrect();
      setLiveAnnouncement(`Certification Bounty Claimed! ${data.claimerNickname} earned +${data.bonusAmount} ${data.unit} against ${data.championNickname}!`);
    });

    const recordPodiumBountyUnlock = ({ giantSlayerIds = [], crownDefendedIds = [] } = {}) => {
      if (newSocket.id && giantSlayerIds.includes(newSocket.id)) recordAchievement('GIANT_SLAYER');
      if (newSocket.id && crownDefendedIds.includes(newSocket.id)) recordAchievement('CROWN_DEFENDED');
    };
    newSocket.on('hr-game-finished', recordPodiumBountyUnlock);
    newSocket.on('ff-game-finished', recordPodiumBountyUnlock);
    newSocket.on('bb-game-finished', recordPodiumBountyUnlock);

    // Anonymous Multi-Round Runoff Group Voting listeners
    newSocket.on('game-vote-state', (state) => {
      if (state?.round === 1 && state?.totalVoted === 0) {
        setMyVote(null);
      }
      setVoteState(state);
      setVoteWinner(null);
      if (state?.active) setShowVoteModal(true);
    });
    newSocket.on('game-vote-tick', ({ timeLeft }) => {
      setVoteState((prev) => (prev ? { ...prev, timeLeft } : prev));
    });
    newSocket.on('game-vote-runoff', ({ round, candidates }) => {
      setMyVote(null);
      soundManager.playClick();
      setLiveAnnouncement(`Vote narrowed to Round ${round} with ${candidates?.length || 2} finalists! Cast your anonymous ballot.`);
    });
    newSocket.on('game-vote-cancelled', ({ reason } = {}) => {
      setShowVoteModal(false);
      setVoteState(null);
      setVoteWinner(null);
      setMyVote(null);
      setLiveAnnouncement(reason || 'Anonymous group vote closed.');
    });
    newSocket.on('game-vote-winner', (result) => {
      setVoteWinner(result);
      setVoteState((prev) => (prev ? { ...prev, active: false } : prev));
      setShowVoteModal(true);
      soundManager.playFanfare();
      if (result?.winner) {
        setGameMode(result.winner);
        setHostSettings((prev) => ({ ...prev, gameMode: result.winner }));
        setLiveAnnouncement(`Anonymous group vote selected ${result.winner}!`);
      }
    });

    const markNonClassicInGame = () => {
      setPlayerState((prev) => (prev === 'LOBBY' ? 'IN_GAME' : prev));
    };
    for (const ev of ['hp-teaser', 'gp-race-started', 'hr-teaser', 'ff-round-started', 'sab-game-started', 'bb-game-started', 'boss-game-started', 'rr-game-started']) {
      newSocket.on(ev, markNonClassicInGame);
    }

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Auto-dismiss Certification Bounty toast after 5 seconds
  useEffect(() => {
    if (!bountyToast) return undefined;
    const t = setTimeout(() => setBountyToast(null), 5000);
    return () => clearTimeout(t);
  }, [bountyToast]);

  // Local 1s visual countdown for Hands-Free Play-Along auto-advance
  useEffect(() => {
    if (autoAdvanceSeconds <= 0) return undefined;
    const t = setTimeout(() => setAutoAdvanceSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [autoAdvanceSeconds]);

  // Accessible focus trapping & Escape handling for Host modals
  useFocusTrap(showSettingsModal, settingsModalRef, () => setShowSettingsModal(false));
  useFocusTrap(showStopHostingConfirm, stopModalRef, () => setShowStopHostingConfirm(false));

  // Spacebar to start game when in Host Lobby (ignores interactive controls & modals)
  useEffect(() => {
    if (role !== 'HOST' || hostGameState !== 'LOBBY' || players.length === 0) return;
    const handleSpacebar = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(e.target?.tagName) || e.target?.closest?.('button, a, [role="button"], [role="radio"]')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleHostStartGame();
      }
    };
    window.addEventListener('keydown', handleSpacebar);
    return () => window.removeEventListener('keydown', handleSpacebar);
  }, [role, hostGameState, players.length, socket, gameMode]);

  // Keyboard navigation for player & play-along host answers (1, 2, 3, 4 or A, B, C, D)
  useEffect(() => {
    const isPlayerAnswering = role === 'PLAYER' && playerState === 'QUESTION';
    const isHostAnswering = role === 'HOST' && hostGameState === 'QUESTION' && Boolean(hostSettings.hostParticipates) && !hostAnsweredChoice;
    if ((!isPlayerAnswering && !isHostAnswering) || !currentQuestionData) return;

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      // The arena answer board handles its own keys (A/D turn, T aims, F blasts)
      if (e.target?.closest?.('.arena')) return;
      const key = e.key.toUpperCase();
      let choiceId = null;
      if (key === '1' || key === 'A' || key === 'T') choiceId = 'A';
      if (key === '2' || key === 'B' || key === 'F') choiceId = 'B';
      if (key === '3' || key === 'C') choiceId = 'C';
      if (key === '4' || key === 'D') choiceId = 'D';

      if (choiceId) {
        e.preventDefault();
        if (isHostAnswering) submitHostChoice(choiceId);
        else submitPlayerChoice(choiceId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [role, playerState, hostGameState, hostSettings.hostParticipates, hostAnsweredChoice, currentQuestionData]);

  // Host Action: Select Arcade Cabinet Game Mode
  const handleSelectGameMode = (newMode) => {
    setGameMode(newMode);
    setHostSettings((prev) => ({ ...prev, gameMode: newMode }));
    soundManager.playClick();
    if (socket && roomPin) {
      socket.emit('change-game-mode', { gameMode: newMode });
    }
  };

  // Real-time calculation of available questions in pool
  const availableQuestions = React.useMemo(() => {
    if (hostSettings.filterType === 'sections' && (!hostSettings.selectedSections || hostSettings.selectedSections.length === 0)) {
      return [];
    }
    if (hostSettings.filterType === 'subjects' && (!hostSettings.selectedSubjects || hostSettings.selectedSubjects.length === 0)) {
      return [];
    }
    return getFilteredQuestions({
      certTrack: hostSettings.certTrack || 'all',
      domain: hostSettings.filterType === 'domain' ? hostSettings.domain : 'all',
      sections: hostSettings.filterType === 'sections' ? hostSettings.selectedSections : [],
      subjects: hostSettings.filterType === 'subjects' ? hostSettings.selectedSubjects : []
    });
  }, [hostSettings.certTrack, hostSettings.domain, hostSettings.filterType, hostSettings.selectedSections, hostSettings.selectedSubjects]);

  const allAvailableSections = React.useMemo(() => {
    return getAllSections(hostSettings.certTrack || 'all');
  }, [hostSettings.certTrack]);

  const allAvailableSubjects = React.useMemo(() => {
    return getAllSubjects(hostSettings.certTrack || 'all');
  }, [hostSettings.certTrack]);

  const handleToggleSection = (sectionId) => {
    soundManager.playClick();
    setHostSettings((prev) => {
      const current = prev.selectedSections || [];
      const updated = current.includes(sectionId)
        ? current.filter(id => id !== sectionId)
        : [...current, sectionId];
      return { ...prev, selectedSections: updated };
    });
  };

  const handleSelectAllSections = () => {
    soundManager.playClick();
    const allIds = [];
    allAvailableSections.forEach(c => {
      (c.domains || []).forEach(d => {
        (d.sections || []).forEach(s => allIds.push(s.id));
      });
    });
    setHostSettings(prev => ({ ...prev, selectedSections: allIds }));
  };

  const handleClearSections = () => {
    soundManager.playClick();
    setHostSettings(prev => ({ ...prev, selectedSections: [] }));
  };

  const handleToggleSubject = (subjectKey) => {
    soundManager.playClick();
    setHostSettings((prev) => {
      const current = prev.selectedSubjects || [];
      const updated = current.includes(subjectKey)
        ? current.filter(k => k !== subjectKey)
        : [...current, subjectKey];
      return { ...prev, selectedSubjects: updated };
    });
  };

  const handleSelectAllSubjects = () => {
    soundManager.playClick();
    setHostSettings(prev => ({ ...prev, selectedSubjects: allAvailableSubjects.map(s => s.key) }));
  };

  const handleClearSubjects = () => {
    soundManager.playClick();
    setHostSettings(prev => ({ ...prev, selectedSubjects: [] }));
  };

  // Host Action: Create Room
  const handleHostCreateRoom = () => {
    if (!socket) return;
    if (availableQuestions.length === 0) {
      soundManager.playError();
      setErrorMessage('⚠️ Zero questions found matching this filter. Please choose at least one section or subject.');
      return;
    }
    setErrorMessage('');
    const payload = {
      ...hostSettings,
      sections: hostSettings.filterType === 'sections' ? hostSettings.selectedSections : [],
      subjects: hostSettings.filterType === 'subjects' ? hostSettings.selectedSubjects : [],
      domain: hostSettings.filterType === 'domain' ? hostSettings.domain : 'all'
    };
    socket.emit('create-room', payload, (res) => {
      if (res && res.success) {
        setRoomPin(res.pin);
        if (res.hostToken) {
          try {
            sessionStorage.setItem('a11yarcade_host_session', JSON.stringify({ pin: res.pin, hostToken: res.hostToken }));
          } catch { /* ignore */ }
        }
        setGameMode(res.gameMode || hostSettings.gameMode || 'CLASSIC');
        if (res.settings) {
          setRoomSettings(res.settings);
        }
        if (res.players) {
          setPlayers(res.players);
        }
        setRole('HOST');
        setHostGameState('LOBBY');
        soundManager.playClick();
      } else {
        setErrorMessage('Failed to create room. Is the server running?');
      }
    });
  };

  // Preload active lazy game-mode chunk while in Lobby so Host & Player mount without missing start events
  useEffect(() => {
    const loader = MODE_LOADERS[gameMode];
    if (loader) {
      loader().catch(() => {});
    }
  }, [gameMode]);

  const pendingHostStartRef = useRef(false);

  const flushPendingHostStart = React.useCallback(() => {
    if (pendingHostStartRef.current && socket) {
      pendingHostStartRef.current = false;
      socket.emit('start-game');
    }
  }, [socket]);

  // Host Action: Start Game
  const handleHostStartGame = () => {
    if (!socket) return;
    soundManager.playClick();
    if (gameMode !== 'CLASSIC') {
      pendingHostStartRef.current = true;
      setHostGameState('IN_GAME');
      return;
    }
    socket.emit('start-game');
  };

  // Host Action: Next Stage
  const handleHostNextStage = () => {
    if (!socket) return;
    soundManager.playClick();
    socket.emit('next-stage');
  };

  // Host Action: Update Match Settings live on server & broadcast
  const handleUpdateSettings = (updated) => {
    const next = { ...hostSettings, ...updated };
    setHostSettings(next);
    if (socket && role === 'HOST' && roomPin) {
      const payload = {
        ...next,
        sections: next.filterType === 'sections' ? (next.selectedSections || []) : [],
        subjects: next.filterType === 'subjects' ? (next.selectedSubjects || []) : [],
        domain: next.filterType === 'domain' ? next.domain : 'all'
      };
      socket.emit('update-room-settings', payload, (res) => {
        if (res && res.success) {
          if (res.settings) setRoomSettings(res.settings);
          soundManager.playClick();
          setLiveAnnouncement('Match settings updated and broadcast to all cadets.');
        } else if (res?.error) {
          setLiveAnnouncement(res.error);
        }
      });
    }
  };

  // Host Action: Return Active Match to Lobby without disconnecting players
  const handleReturnToLobby = () => {
    if (!socket || role !== 'HOST') return;
    soundManager.playClick();
    socket.emit('return-to-lobby', (res) => {
      if (res && res.success) {
        setHostGameState('LOBBY');
        setCurrentQuestionData(null);
        setRoundResults(null);
        setLiveAnnouncement('Returned match to Lobby. You may now reconfigure or change settings.');
      }
    });
    setShowSettingsModal(false);
  };

  // Host Action: Stop Hosting (cleans up room and returns to setup)
  const handleStopHosting = () => {
    soundManager.playClick();
    if (socket && role === 'HOST') {
      socket.emit('stop-hosting', () => {
        resetToModeSelection();
      });
    } else {
      resetToModeSelection();
    }
    setShowStopHostingConfirm(false);
    setShowSettingsModal(false);
  };

  // Player Action: Join Room (Option B: Nickname + 4-Digit Passcode)
  const handlePlayerJoin = (e) => {
    e.preventDefault();
    if (!socket) return;
    setErrorMessage('');

    if (!playerPinInput.trim()) {
      setErrorMessage('Please enter a 4-letter Room PIN.');
      return;
    }
    if (!playerNickname.trim()) {
      setErrorMessage('Please enter your nickname.');
      return;
    }
    const cleanPasscode = String(userPasscode || '').trim();
    if (cleanPasscode && !/^\d{4}$/.test(cleanPasscode)) {
      setErrorMessage('Passcode must be exactly 4 digits (e.g. 1234), or leave blank to join as a Guest.');
      return;
    }

    const joinPayload = {
      pin: playerPinInput.trim().toUpperCase(),
      nickname: playerNickname.trim(),
      avatar: playerAvatar,
      userPin: cleanPasscode,
      heldCerts: playerHeldCerts
    };

    socket.emit('join-room', joinPayload, (res) => {
      if (res && res.success) {
        // Cache user credentials locally & persist reconnect session
        try {
          localStorage.setItem('a11yarcade_user', JSON.stringify({
            nickname: playerNickname.trim(),
            avatar: playerAvatar
            // passcode intentionally NOT persisted: localStorage is readable by any script on the origin
          }));
          // Persist the server-issued rejoinToken: required to reclaim this seat after a disconnect
          sessionStorage.setItem('a11yarcade_player_session', JSON.stringify({ ...joinPayload, rejoinToken: res.rejoinToken }));
        } catch (err) {
          console.error('Failed to save user credentials locally:', err);
        }

        setRole('PLAYER');
        setRoomPin(joinPayload.pin);
        setGameMode(res.gameMode || 'CLASSIC');
        if (res.roomSettings) {
          setRoomSettings(res.roomSettings);
        }
        setPlayerState('LOBBY');
        setLiveAnnouncement(`Joined room ${joinPayload.pin} as ${res.player?.nickname || joinPayload.nickname}.`);
        soundManager.playClick();
      } else {
        setErrorMessage(res?.error || 'Failed to join room.');
      }
    });
  };

  // Player Action: Submit Answer Choice
  const submitPlayerChoice = (choiceId) => {
    if (!socket || playerState !== 'QUESTION') return;
    soundManager.playClick();
    setPlayerState('SUBMITTED');

    const choiceObj = (currentQuestionData?.question?.choices || currentQuestionData?.choices)?.find(c => c.id === choiceId);
    const shapeLabel = choiceObj?.shape === 'triangle' ? '▲ Triangle' : choiceObj?.shape === 'diamond' ? '◆ Diamond' : choiceObj?.shape === 'circle' ? '● Circle' : '■ Square';
    const choiceText = choiceObj?.text ? ` (${choiceObj.text})` : '';
    setLiveAnnouncement(`Answer submitted: Choice ${choiceId} ${shapeLabel}${choiceText}. Locked in!`);

    // Haptic feedback on mobile if supported
    if (navigator.vibrate) {
      navigator.vibrate(40);
    }

    socket.emit('submit-answer', { choiceId }, (res) => {
      if (!res?.success) {
        console.error('Submission failed:', res?.error);
      }
    });
  };

  // Play-Along Host Action: Submit Answer directly from Host screen
  const submitHostChoice = (choiceId) => {
    if (!socket || hostGameState !== 'QUESTION' || hostAnsweredChoice) return;
    soundManager.playClick();
    setHostAnsweredChoice(choiceId);
    setLiveAnnouncement(`Host answer submitted: Choice ${choiceId}.`);
    socket.emit('submit-answer', { choiceId }, (res) => {
      if (!res?.success) {
        setHostAnsweredChoice(null);
      }
    });
  };

  // Anonymous Multi-Round Runoff Group Voting Actions
  const handleStartGameVote = () => {
    if (!socket) return;
    soundManager.playClick();
    setMyVote(null);
    setVoteWinner(null);
    socket.emit('start-game-vote', { durationSec: 25 }, (res) => {
      if (res && !res.success && res.error) {
        setErrorMessage(res.error);
        setLiveAnnouncement(res.error);
        setTimeout(() => setErrorMessage(''), 4000);
      }
    });
  };

  const handleCastGameVote = (modeKey) => {
    if (!socket) return;
    soundManager.playClick();
    socket.emit('cast-game-vote', { gameMode: modeKey }, (res) => {
      if (res?.success) {
        setMyVote(modeKey);
        setLiveAnnouncement(`Anonymous vote cast for ${modeKey}.`);
      }
    });
  };

  const handleCloseGameVoteEarly = () => {
    if (!socket) return;
    soundManager.playClick();
    socket.emit('close-game-vote');
  };

  const resetToModeSelection = () => {
    try {
      sessionStorage.removeItem('a11yarcade_host_session');
      sessionStorage.removeItem('a11yarcade_player_session');
    } catch { /* ignore */ }
    setRole(null);
    setHostGameState('LOBBY');
    setPlayerState('JOIN_FORM');
    setBlasterCode(null);
    setRoomPin('');
    setPlayers([]);
    setCurrentQuestionData(null);
    setRoundResults(null);
    setLeaderboard([]);
    setShowSettingsModal(false);
    setShowStopHostingConfirm(false);
  };

  // Host In-Game Persistent Command Bar (renders across all 8 cabinet game modes)

  // Host Match Settings & Curriculum Modal

  // Host Stop Hosting Confirmation Dialog

  // ==========================================
  // VIEW RENDERER (Wrapped in Root Accessible Status Region)
  // ==========================================
  const handleLaunchBlaster = () => {
    if (!socket || blasterBusy) return;
    setBlasterBusy(true);
    socket.emit('launch-blaster', {}, (res) => {
      setBlasterBusy(false);
      if (res && res.success) setBlasterCode(res.code);
      else setLiveAnnouncement((res && res.error) || 'Could not open an A11y-blaster room.');
    });
  };

  const handleEndBlaster = () => {
    if (!socket) return;
    socket.emit('end-blaster', {}, () => setBlasterCode(null));
  };

  const renderViewContent = () => {
    if (!role) {
    return <LiveSetupView allAvailableSections={allAvailableSections} allAvailableSubjects={allAvailableSubjects} availableQuestions={availableQuestions} errorMessage={errorMessage} handleClearSections={handleClearSections} handleClearSubjects={handleClearSubjects} handleHostCreateRoom={handleHostCreateRoom} handlePlayerJoin={handlePlayerJoin} handleSelectAllSections={handleSelectAllSections} handleSelectAllSubjects={handleSelectAllSubjects} handleSelectGameMode={handleSelectGameMode} handleToggleSection={handleToggleSection} handleToggleSubject={handleToggleSubject} hostSettings={hostSettings} onOpenGuide={setGuideMode} playerAvatar={playerAvatar} playerHeldCerts={playerHeldCerts} playerNickname={playerNickname} playerPinInput={playerPinInput} setHostSettings={setHostSettings} setPlayerAvatar={setPlayerAvatar} setPlayerNickname={setPlayerNickname} setPlayerPinInput={setPlayerPinInput} setUserPasscode={setUserPasscode} togglePlayerHeldCert={togglePlayerHeldCert} userPasscode={userPasscode} />;
  }

  // ==========================================
  // VIEW 2: HOST SCREENS
  // ==========================================
  if (role === 'HOST') {
    // 2A: Host Lobby Screen (Stitch Neo-Arcade Architecture)
    if (hostGameState === 'LOBBY') {
      return <>
        <BlasterLaunchCard role="HOST" code={blasterCode} nickname={playerNickname || 'Host'} onLaunch={handleLaunchBlaster} onEnd={handleEndBlaster} busy={blasterBusy} />
        <HostLobbyView availableQuestions={availableQuestions} copiedLink={copiedLink} gameMode={gameMode} handleCopyInviteLink={handleCopyInviteLink} handleHostStartGame={handleHostStartGame} handleSelectGameMode={handleSelectGameMode} handleStartGameVote={handleStartGameVote} handleUpdateSettings={handleUpdateSettings} hostSettings={hostSettings} onOpenGuide={setGuideMode} players={players} qrDataUrl={qrDataUrl} roomPin={roomPin} roomSettings={roomSettings} setHostSettings={setHostSettings} setLiveAnnouncement={setLiveAnnouncement} setPlayers={setPlayers} setShowQrModal={setShowQrModal} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} showQrModal={showQrModal} socket={socket} />
      </>;
    }

    // Route to specialized Game Mode views with local ErrorBoundary + Suspense so Host Command Deck stays mounted
    const ActiveHostMode = MODE_COMPONENTS[gameMode];
    if (ActiveHostMode) {
      return (
        <div style={{ maxWidth: '1380px', margin: '0 auto', width: '100%' }}>
          {<HostInGameHeader gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />}
          <ErrorBoundary onReset={handleReturnToLobby}>
            <Suspense fallback={<div role="status" className="card" style={{ padding: '2rem', textAlign: 'center' }}>Loading arcade cabinet...</div>}>
              <ActiveHostMode
                socket={socket}
                role="HOST"
                roomPin={roomPin}
                onLeave={handleReturnToLobby}
              />
              <CabinetMountedSignal onMounted={flushPendingHostStart} />
            </Suspense>
          </ErrorBoundary>
        </div>
      );
    }

    // 2B: Host Question Screen (Classic Mode — playable directly when hostParticipates!)
    if (hostGameState === 'QUESTION' && currentQuestionData) {
      return <HostQuestionScreen answeredCount={answeredCount} currentQuestionData={currentQuestionData} gameMode={gameMode} handleHostNextStage={handleHostNextStage} handleReturnToLobby={handleReturnToLobby} hostAnsweredChoice={hostAnsweredChoice} hostGameState={hostGameState} hostSettings={hostSettings} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} submitHostChoice={submitHostChoice} timerLeft={timerLeft} />;
    }

    // 2C: Host Reveal Screen
    if (hostGameState === 'REVEAL' && roundResults) {
      return <HostRevealScreen autoAdvanceSeconds={autoAdvanceSeconds} discussionSpotlight={discussionSpotlight} gameMode={gameMode} handleHostNextStage={handleHostNextStage} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} roundResults={roundResults} setDiscussionSpotlight={setDiscussionSpotlight} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />;
    }

    // 2D: Host Leaderboard Screen
    if (hostGameState === 'LEADERBOARD') {
      return <HostLeaderboardScreen gameMode={gameMode} handleHostNextStage={handleHostNextStage} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} leaderboard={leaderboard} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />;
    }

    // 2E: Host Final Podium Screen
    if (hostGameState === 'PODIUM') {
      return <HostPodiumScreen gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} leaderboard={leaderboard} matchInsights={matchInsights} players={players} podiumData={podiumData} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />;
    }
  }

  // ==========================================
  // VIEW 3: PLAYER SCREENS (Mobile & Tab)
  // ==========================================
  if (role === 'PLAYER') {
    // 3A: Player Join Form
    if (playerState === 'JOIN_FORM') {
      return <PlayerJoinForm errorMessage={errorMessage} handlePlayerJoin={handlePlayerJoin} isAutoFilledPin={isAutoFilledPin} playerAvatar={playerAvatar} playerHeldCerts={playerHeldCerts} playerNickname={playerNickname} playerPinInput={playerPinInput} setPlayerAvatar={setPlayerAvatar} setPlayerNickname={setPlayerNickname} setPlayerPinInput={setPlayerPinInput} setUserPasscode={setUserPasscode} togglePlayerHeldCert={togglePlayerHeldCert} userPasscode={userPasscode} />;
    }

    // Route to specialized Game Mode views for Player
    const ActivePlayerMode = MODE_COMPONENTS[gameMode];
    if (ActivePlayerMode) {
      return (
        <ErrorBoundary onReset={resetToModeSelection}>
          {playerState === 'LOBBY' && (
            <div style={{ maxWidth: '640px', margin: '0 auto 0.85rem auto', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.55rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setGuideMode(gameMode)}
                style={{ minHeight: '44px', fontSize: '0.84rem', fontWeight: 700 }}
              >
                ❓ How to Play
              </button>
              {roomSettings?.hostParticipates && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleStartGameVote}
                  style={{ minHeight: '44px', fontSize: '0.84rem', fontWeight: 700, borderColor: 'var(--arcade-cyan)' }}
                >
                  🗳️ Anonymous Group Vote
                </button>
              )}
            </div>
          )}
          <Suspense fallback={<div role="status" className="card" style={{ padding: '2rem', textAlign: 'center' }}>Loading arcade cabinet...</div>}>
            <ActivePlayerMode
              socket={socket}
              role="PLAYER"
              roomPin={playerPinInput}
              onLeave={resetToModeSelection}
            />
          </Suspense>
        </ErrorBoundary>
      );
    }

    // 3B: Player in Lobby (Classic Mode)
    if (playerState === 'LOBBY') {
      return <PlayerLobbyScreen gameMode={gameMode} onOpenGuide={setGuideMode} onStartGameVote={handleStartGameVote} playerAvatar={playerAvatar} playerHeldCerts={playerHeldCerts} playerNickname={playerNickname} playerPinInput={playerPinInput} roomSettings={roomSettings} />;
    }

    // 3C: Player Answering Buttons (Kahoot Touch Pad)
    if (playerState === 'QUESTION') {
      return <PlayerAnswerPad currentQuestionData={currentQuestionData} submitPlayerChoice={submitPlayerChoice} timerLeft={timerLeft} />;
    }

    // 3D: Player Submitted Screen
    if (playerState === 'SUBMITTED') {
      return <PlayerSubmittedScreen  />;
    }

    // 3E: Player Round Result
    if (playerState === 'REVEAL' && playerRoundFeedback) {
      return <PlayerRoundResult playerRoundFeedback={playerRoundFeedback} socket={socket} />;
    }

    // 3F: Player Podium
    if (playerState === 'PODIUM') {
      return <PlayerPodiumScreen leaderboard={leaderboard} resetToModeSelection={resetToModeSelection} socket={socket} />;
    }
  }

    return null;
  };

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      {bountyToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: '1rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1300,
            maxWidth: '92vw',
            padding: '0.75rem 1.25rem',
            borderRadius: '12px',
            background: 'var(--bg-surface-elevated, #0f172a)',
            border: '2px solid var(--arcade-yellow, #facc15)',
            color: 'var(--text-primary, #f8fafc)',
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            fontWeight: 800,
            fontSize: '0.92rem'
          }}
        >
          <span aria-hidden="true" style={{ fontSize: '1.35rem' }}>🎯</span>
          <span>
            GIANT-SLAYER BOUNTY! {bountyToast.claimerNickname} claimed +{bountyToast.bonusAmount} {bountyToast.unit} vs. Certified Champion {bountyToast.championNickname}!
          </span>
        </div>
      )}
      <TauntNotificationToast taunt={activeTaunt} onDismiss={() => setActiveTaunt(null)} />
      <CelebrationBroadcastOverlay eventData={activeCelebration} onDismiss={() => setActiveCelebration(null)} />
      {voteState?.active && !showVoteModal && (
        <div style={{ position: 'fixed', bottom: '1rem', right: '1rem', zIndex: 1120 }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowVoteModal(true)}
            style={{ minHeight: '44px', fontWeight: 800, boxShadow: '0 8px 24px rgba(0,0,0,0.45)' }}
          >
            🗳️ Reopen Active Group Vote ({voteState.timeLeft}s)
          </button>
        </div>
      )}
      <LobbyVoteModal
        isOpen={showVoteModal}
        voteState={voteState}
        voteWinner={voteWinner}
        myVote={myVote}
        role={role}
        onCastVote={handleCastGameVote}
        onCloseEarly={handleCloseGameVoteEarly}
        onPreviewGuide={(m) => setGuideMode(m)}
        onDismiss={() => setShowVoteModal(false)}
      />
      <HowToPlayModal modeKey={guideMode} onClose={() => setGuideMode(null)} />
      {<HostSettingsModal allAvailableSections={allAvailableSections} allAvailableSubjects={allAvailableSubjects} availableQuestions={availableQuestions} handleClearSections={handleClearSections} handleClearSubjects={handleClearSubjects} handleReturnToLobby={handleReturnToLobby} handleSelectAllSections={handleSelectAllSections} handleSelectGameMode={handleSelectGameMode} handleToggleSection={handleToggleSection} handleToggleSubject={handleToggleSubject} handleUpdateSettings={handleUpdateSettings} hostGameState={hostGameState} hostSettings={hostSettings} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} settingsModalRef={settingsModalRef} showSettingsModal={showSettingsModal} />}
      {<StopHostingConfirmModal handleStopHosting={handleStopHosting} roomPin={roomPin} setShowStopHostingConfirm={setShowStopHostingConfirm} showStopHostingConfirm={showStopHostingConfirm} stopModalRef={stopModalRef} />}
      {/* Players see the host's A11y-blaster invite in every game's lobby, outside a live question */}
      {role === 'PLAYER' && blasterCode && playerState !== 'QUESTION' && playerState !== 'JOIN_FORM' && (
        <BlasterLaunchCard role="PLAYER" code={blasterCode} nickname={playerNickname} />
      )}
      {renderViewContent()}
    </>
  );
}
