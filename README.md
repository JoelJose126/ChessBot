# Hybrid Chess AI (Gemma 4b)

*Vibe coded just to have some fun based on an afternoon idea!* ☕♟️

## Our Goal
To build a professional-grade, multi-modal chess dashboard where users can play against a local LLM (Gemma 4b). Because LLMs are prone to "hallucinating" illegal moves, we built a **Hybrid Referee Architecture**: an underlying deterministic engine (`python-chess`) mathematically verifies every move the LLM attempts, creating a seamless and legal playing experience.

---

A chess application where you play against a local LLM (Gemma 4b) with a hard-coded referee to ensure legal moves.

## Prerequisites
1.  **Ollama:** Install from [ollama.com](https://ollama.com/).
2.  **Gemma 4b:** Run `ollama run gemma:4b` to download and serve the model.
3.  **Python 3.10+**
4.  **Node.js & npm**

## Setup & Running

### 1. Backend (Python)
```bash
cd backend
# Create venv if you haven't (already done by the agent)
.\venv\Scripts\activate
python main.py
```
The backend will run on `http://localhost:8000`.

### 2. Frontend (React)
```bash
cd frontend
npm run dev
```
The frontend will run on `http://localhost:5173`.

## Game Modes
1.  **2 Player (PvP):** Play against someone locally on the same board.
2.  **1 Player (vs AI - Gemma):** Play against the local Gemma 4b model.
3.  **1 Player (vs CPU - Stockfish):** Play against the Stockfish engine.

> **Note:** For "vs CPU" mode, you need to have the `stockfish` binary installed and accessible in your system PATH, or place it in the `backend/` directory as `stockfish.exe`.
-   **Soul:** Gemma 4b (via Ollama) generates moves based on FEN strings.
-   **Referee:** `python-chess` validates every AI move. If illegal, it triggers a retry loop (up to 3 times) before falling back to a random legal move.
-   **Interface:** React + `react-chessboard` for a smooth, drag-and-drop experience.

## Debugging
The right-hand panel shows the AI's "thought process" (number of attempts) and UCI move selections.
