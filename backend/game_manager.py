import chess
from typing import Optional, List

class GameManager:
    def __init__(self):
        self.board = chess.Board()
        self.move_history = []
        self.mode = "pvp"  # modes: pvp, pvai, pvcpu

    def set_mode(self, mode: str):
        self.mode = mode
        return {"mode": self.mode}

    def get_fen(self) -> str:
        return self.board.fen()

    def make_move(self, move_uci: str) -> dict:
        try:
            move = chess.Move.from_uci(move_uci)
            if move in self.board.legal_moves:
                self.board.push(move)
                self.move_history.append(move_uci)
                return {
                    "success": True, 
                    "fen": self.board.fen(), 
                    "is_checkmate": self.board.is_checkmate(),
                    "is_stalemate": self.board.is_stalemate()
                }
            else:
                return {"success": False, "error": "Illegal move"}
        except ValueError:
            return {"success": False, "error": "Invalid UCI format"}

    def reset_game(self):
        self.board = chess.Board()
        self.move_history = []
        return self.board.fen()

    def get_legal_moves(self) -> List[str]:
        return [move.uci() for move in self.board.legal_moves]
