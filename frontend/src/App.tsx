import { useState, useEffect, useMemo, useRef } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import axios from 'axios';
import './App.css';

const API_URL = `http://${window.location.hostname}:8000`;

// Web Audio API Synthesizer for reliable, offline sounds
const playSynthSound = (type: 'move' | 'capture' | 'check' | 'end' | 'yourTurn') => {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    
    if (type === 'move') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);
      gain.gain.setValueAtTime(1.5, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === 'capture') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(250, now);
      osc.frequency.exponentialRampToValueAtTime(50, now + 0.15);
      gain.gain.setValueAtTime(1.0, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === 'check') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800, now);
      gain.gain.setValueAtTime(0.8, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'end') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400, now);
      osc.frequency.setValueAtTime(600, now + 0.2);
      osc.frequency.setValueAtTime(800, now + 0.4);
      gain.gain.setValueAtTime(1.0, now);
      gain.gain.linearRampToValueAtTime(1.0, now + 0.6);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 1.0);
      osc.start(now);
      osc.stop(now + 1.0);
    } else if (type === 'yourTurn') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(500, now);
      osc.frequency.setValueAtTime(700, now + 0.15);
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch (e) {
    console.error("Audio playback failed", e);
  }
};

const cloneGame = (g: Chess) => {
  const clone = new Chess();
  clone.loadPgn(g.pgn());
  return clone;
};

function App() {
  const [game, setGame] = useState(new Chess());
  const [mode, setMode] = useState('pvp');
  const [status, setStatus] = useState('White to move');
  const [aiThinking, setAiThinking] = useState(false);
  const [aiLogs, setAiLogs] = useState<any[]>([]);
  
  // Visual/UX states
  const [moveFrom, setMoveFrom] = useState<string | null>(null);
  const [optionSquares, setOptionSquares] = useState({});
  const [lastMoveSquares, setLastMoveSquares] = useState({});
  const [capturedPieces, setCapturedPieces] = useState<{w: string[], b: string[]}>({w: [], b: []});
  const [gameOver, setGameOver] = useState<{winner: string | null, reason: string} | null>(null);
  const [sysLogs, setSysLogs] = useState<string[]>([]);
  const [isLogsOpen, setIsLogsOpen] = useState(false);

  const logDebug = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setSysLogs(prev => [`[${time}] ${msg}`, ...prev].slice(0, 50));
    console.log(`[SYS] ${msg}`);
  };

  useEffect(() => {
    logDebug("App mounted, fetching state...");
    fetchGameState();
  }, []);

  const fetchGameState = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/state`);
      const newGame = new Chess(data.fen);
      setGame(newGame);
      setMode(data.mode);
      calculateCaptured(newGame);
      logDebug(`State fetched. Mode: ${data.mode}`);
    } catch (e: any) {
      logDebug(`Server Offline: ${e.message}`);
      setStatus('Server Offline');
    }
  };

  const calculateCaptured = (currentSubGame: Chess) => {
    // We need to count ALL captured pieces from the beginning of the game.
    // The previous logic pushed to local arrays but rebuilt them from scratch every time.
    // However, `history` contains the entire game history, so rebuilding from scratch is correct,
    // provided we are pushing correctly. 
    
    // BUT chess.js history() captured field is just the piece symbol ('p', 'n', etc).
    // Let's verify we are extracting it correctly for both sides.
    const history = currentSubGame.history({ verbose: true });
    const whiteTaken: string[] = []; // Black pieces taken by White
    const blackTaken: string[] = []; // White pieces taken by Black
    
    const valueMap: any = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    
    history.forEach(m => {
      if (m.captured) {
        if (m.color === 'w') whiteTaken.push(m.captured);
        else blackTaken.push(m.captured);
      }
    });

    const sorter = (a: string, b: string) => valueMap[a] - valueMap[b];
    
    setCapturedPieces({ 
      w: whiteTaken.sort(sorter), 
      b: blackTaken.sort(sorter) 
    });
  };

  const getCheckSquare = (g: Chess) => {
    if (!g.inCheck()) return null;
    const board = g.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] && board[r][c].type === 'k' && board[r][c].color === g.turn()) {
          const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
          return `${files[c]}${8 - r}`;
        }
      }
    }
    return null;
  };

  const getBoardStyles = () => {
    const styles = { ...lastMoveSquares, ...optionSquares };
    const checkSquare = getCheckSquare(game);
    if (checkSquare) {
      styles[checkSquare] = {
        ...styles[checkSquare],
        background: 'radial-gradient(ellipse at center, rgba(255, 0, 0, 0.8) 0%, rgba(255, 0, 0, 0.4) 50%, transparent 100%)',
        borderRadius: '50%'
      };
    }
    return styles;
  };

  const playSound = (move: any) => {
    if (move.san.includes('#')) {
      playSynthSound('end');
    } else if (move.san.includes('+')) {
      playSynthSound('check');
    } else if (move.captured) {
      playSynthSound('capture');
    } else {
      playSynthSound('move');
    }
  };

  const onDrop = (source: string, target: string) => {
    if (gameOver) return false;
    const gameCopy = cloneGame(game);
    try {
      const move = gameCopy.move({ from: source, to: target, promotion: 'q' });
      if (!move) {
        logDebug(`Invalid drop: ${source}->${target}`);
        return false;
      }

      playSound(move);
      setGame(gameCopy);
      setLastMoveSquares({
        [source]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' },
        [target]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' }
      });
      calculateCaptured(gameCopy);
      
      // Log human move
      const moveObj = game.move({ from: source, to: target, promotion: 'q' });
      if (mode !== 'pvp') {
        setAiLogs(prev => [{
          move: moveObj.san,
          thought: 'Player Move',
          reasoning: '-'
        }, ...prev]);
      }

      executeMove(`${source}${target}`, gameCopy);
      return true;
    } catch (e: any) {
      logDebug(`onDrop error: ${e.message}`);
      return false;
    }
  };

  const executeMove = async (moveUCI: string, currentGame: Chess) => {
    try {
      logDebug(`Sending move to server: ${moveUCI}`);
      const { data } = await axios.post(`${API_URL}/move`, { move: moveUCI });
      logDebug(`Server verified move: ${moveUCI}`);
      
      checkGameOver(currentGame); 

      if (currentGame.isGameOver()) return;

      if (mode === 'pvai') triggerAiMove(currentGame);
      else if (mode === 'pvcpu') triggerCpuMove(currentGame);
      else setStatus(currentGame.turn() === 'w' ? 'White Turn' : 'Black Turn');
    } catch (e: any) {
      logDebug(`executeMove Error: ${e?.response?.data?.detail || e.message}`);
      fetchGameState();
    }
  };

  const checkGameOver = (g: Chess) => {
    if (g.isCheckmate()) {
      const winner = g.turn() === 'w' ? 'Black' : 'White';
      setGameOver({ winner, reason: 'Checkmate' });
      playSynthSound('end');
    } else if (g.isDraw()) {
      setGameOver({ winner: null, reason: 'Draw/Stalemate' });
      playSynthSound('end');
    }
  };

  const executeUciMove = (gameInstance: Chess, uci: string) => {
    try {
      return gameInstance.move({
        from: uci.substring(0, 2),
        to: uci.substring(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined
      });
    } catch (e: any) {
      logDebug(`executeUciMove crashed for ${uci}: ${e.message}`);
      throw e;
    }
  };

  const triggerAiMove = async (currentGame: Chess) => {
    setAiThinking(true);
    setStatus('Gemma Thinking...');
    logDebug('Requesting AI move...');
    try {
      const { data } = await axios.post(`${API_URL}/ai-move`);
      logDebug(`AI returned move: ${data.move}`);
      const gameCopy = cloneGame(currentGame);
      executeUciMove(gameCopy, data.move);
      updateAfterEngine(gameCopy, {
        move: data.move,
        thought: data.thought,
        reasoning: data.reasoning,
        evaluation: `Eval: ${data.eval_after} (${data.eval_before} -> ${data.eval_after})`
      });
    } catch (e: any) { 
      logDebug(`AI Error: ${e?.response?.data?.detail || e.message}`);
      setStatus('AI Error'); 
    }
    finally { setAiThinking(false); }
  };

  const triggerCpuMove = async (currentGame: Chess) => {
    setAiThinking(true);
    setStatus('CPU Thinking...');
    logDebug('Requesting CPU move...');
    try {
      const { data } = await axios.post(`${API_URL}/cpu-move`);
      logDebug(`CPU returned move: ${data.move}`);
      const gameCopy = cloneGame(currentGame);
      executeUciMove(gameCopy, data.move);
      updateAfterEngine(gameCopy, {
        move: data.move,
        thought: 'Stockfish Analysis',
        reasoning: 'Engine choice at optimal depth.'
      });
    } catch (e: any) { 
      logDebug(`CPU Error: ${e?.response?.data?.detail || e.message}`);
      setStatus('CPU Error'); 
    }
    finally { setAiThinking(false); }
  };

  const updateAfterEngine = (newGame: Chess, log: any) => {
    const history = newGame.history({ verbose: true });
    const lastMove = history[history.length - 1];
    if (lastMove) {
      playSound(lastMove);
      setLastMoveSquares({
        [lastMove.from]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' },
        [lastMove.to]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' }
      });
    }
    setGame(newGame);
    setAiLogs(prev => [log, ...prev]);
    calculateCaptured(newGame);
    checkGameOver(newGame);
    if (!newGame.isGameOver()) {
       setStatus('Your turn');
       setTimeout(() => playSynthSound('yourTurn'), 400); // Play turn sound after move sound finishes
    }
  };

  const onSquareClick = (square: string) => {
    if (gameOver) return;
    const piece = game.get(square as any);
    if (!moveFrom) {
      if (piece && piece.color === game.turn()) {
        setMoveFrom(square);
        highlightOptions(square);
      }
      return;
    }
    const gameCopy = cloneGame(game);
    try {
      const move = gameCopy.move({ from: moveFrom, to: square, promotion: 'q' });
      if (move) {
        playSound(move);
        setGame(gameCopy);
        setLastMoveSquares({
          [moveFrom]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' },
          [square]: { backgroundColor: 'rgba(255, 255, 0, 0.4)' }
        });
        calculateCaptured(gameCopy);

        // Log human move
        const moveObj = game.move({ from: moveFrom, to: square, promotion: 'q' });
        if (mode !== 'pvp') {
          setAiLogs(prev => [{
            move: moveObj.san,
            thought: 'Player Move',
            reasoning: '-'
          }, ...prev]);
        }

        executeMove(`${moveFrom}${square}`, gameCopy);
        setMoveFrom(null);
        setOptionSquares({});
      } else {
        logDebug(`Invalid click-move: ${moveFrom}->${square}`);
        if (piece && piece.color === game.turn()) {
          setMoveFrom(square);
          highlightOptions(square);
        } else {
          setMoveFrom(null);
          setOptionSquares({});
        }
      }
    } catch (e: any) {
      logDebug(`onSquareClick error: ${e.message}`);
      setMoveFrom(null);
      setOptionSquares({});
    }
  };

  const highlightOptions = (square: string) => {
    const moves = game.moves({ square: square as any, verbose: true });
    const styles: any = { [square]: { backgroundColor: 'rgba(255, 255, 0, 0.6)' } };
    moves.forEach(m => {
      styles[m.to] = {
        background: game.get(m.to as any) 
          ? 'radial-gradient(circle, rgba(0,0,0,.1) 85%, transparent 85%)'
          : 'radial-gradient(circle, rgba(0,0,0,.1) 25%, transparent 25%)',
        borderRadius: '50%'
      };
    });
    setOptionSquares(styles);
  };

  const reset = async () => {
    logDebug("Resetting game...");
    await axios.post(`${API_URL}/reset`);
    setGame(new Chess());
    setAiLogs([]);
    setSysLogs([]);
    setGameOver(null);
    setCapturedPieces({w: [], b: []});
    setLastMoveSquares({});
    setOptionSquares({});
    setStatus('White to move');
  };

  const changeMode = async (m: string) => {
    logDebug(`Changing mode to ${m}`);
    await axios.post(`${API_URL}/mode`, { mode: m });
    setMode(m);
    reset();
  };

  const PieceIcon = ({type, color}: {type: string, color: string}) => {
    const symbols: any = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
    return <span className={`captured-piece ${color}`}>{symbols[type]}</span>;
  };

  return (
    <div className="app-container">
      {gameOver && (
        <div className="game-over-overlay">
          <div className="game-over-modal">
            <h2>{gameOver.winner ? `${gameOver.winner} Wins!` : 'Draw'}</h2>
            <p>{gameOver.reason}</p>
            <div style={{display: 'flex', gap: '10px', justifyContent: 'center'}}>
              <button onClick={reset}>Play Again</button>
              <button style={{backgroundColor: '#3b82f6'}} onClick={() => {
                const blob = new Blob([game.pgn()], {type: "text/plain;charset=utf-8"});
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `grandmaster_ai_${new Date().toISOString().slice(0,10)}.pgn`;
                link.click();
              }}>Download PGN</button>
              <button style={{backgroundColor: '#555'}} onClick={() => setGameOver(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <header className="header">
        <h1>Grandmaster AI</h1>
        <div className="mode-selector">
          <button className={mode === 'pvp' ? 'active' : ''} onClick={() => changeMode('pvp')}>PvP</button>
          <button className={mode === 'pvai' ? 'active' : ''} onClick={() => changeMode('pvai')}>Gemma 4b</button>
          <button className={mode === 'pvcpu' ? 'active' : ''} onClick={() => changeMode('pvcpu')}>Stockfish</button>
        </div>
      </header>

      <div className="main-content">
        <div className="board-section">
          {/* Pieces taken by Black (White pieces) */}
          <div className="captured-bar top">
            {capturedPieces.b.map((p, i) => <PieceIcon key={i} type={p} color="w" />)}
          </div>
          
          <div className="chessboard-wrapper">
            <Chessboard 
              position={game.fen()} 
              onPieceDrop={onDrop}
              onSquareClick={onSquareClick}
              customSquareStyles={getBoardStyles()}
              arePiecesDraggable={!aiThinking && !gameOver}
              boardWidth={560}
              customDarkSquareStyle={{ backgroundColor: '#779556' }}
              customLightSquareStyle={{ backgroundColor: '#ebecd0' }}
            />
          </div>

          {/* Pieces taken by White (Black pieces) */}
          <div className="captured-bar bottom">
            {capturedPieces.w.map((p, i) => <PieceIcon key={i} type={p} color="b" />)}
          </div>

          <div className="status-footer">
            <div className={`status-indicator ${game.turn()}`}>
              {status}
            </div>
          </div>
        </div>

        <aside className="analysis-sidebar">
          <div className="panel-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>ENGINE SOUL</span>
            {aiThinking && (
              <div className="pulse-loader-small">
                <span>.</span><span>.</span><span>.</span>
              </div>
            )}
          </div>
          <div className="logs-container">
            {aiLogs.map((log, i) => (
              <div key={i} className="log-card">
                <div className="log-header">
                  <span className="move-badge">{log.move}</span>
                  <span className="move-num">#{aiLogs.length - i}</span>
                </div>
                {log.evaluation && <div className="eval-text">{log.evaluation}</div>}
                <div className="thought-text">"{log.thought}"</div>
                <div className="reasoning-text">{log.reasoning}</div>
              </div>
            ))}
          </div>
          <div className="sidebar-buttons" style={{ display: 'flex', gap: '10px', margin: '15px' }}>
            <button className="reset-btn-sidebar" style={{ margin: 0, flex: 1 }} onClick={reset}>RESET GAME</button>
            <button className="reset-btn-sidebar" style={{ margin: 0, flex: 1, backgroundColor: '#3b82f6', color: 'white', borderColor: '#2563eb' }} onClick={() => {
              const blob = new Blob([game.pgn()], {type: "text/plain;charset=utf-8"});
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `grandmaster_ai_${new Date().toISOString().slice(0,10)}.pgn`;
              link.click();
            }}>DOWNLOAD PGN</button>
          </div>
          <div className="system-debug-panel">
            <div className={`debug-header ${isLogsOpen ? 'open' : ''}`} onClick={() => setIsLogsOpen(!isLogsOpen)}>
              <span>SYSTEM LOGS</span>
              <span>{isLogsOpen ? '▼' : '▲'}</span>
            </div>
            {isLogsOpen && (
              <div className="debug-content">
                {sysLogs.map((log, i) => <div key={i}>{log}</div>)}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default App;
