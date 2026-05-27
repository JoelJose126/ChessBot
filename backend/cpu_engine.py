from stockfish import Stockfish
import os

class CPUEngine:
    def __init__(self, path="stockfish"):
        self.engine = None
        self.depth = 12
        try:
            self.engine = Stockfish(path=path)
            self.engine.set_depth(self.depth)
        except Exception as e:
            print(f"Warning: Stockfish binary not found. {e}")

    def get_move_data(self, fen: str) -> dict:
        if not self.engine:
            return None
        
        self.engine.set_fen_position(fen)
        move = self.engine.get_best_move()
        eval_data = self.engine.get_evaluation()
        
        # Format evaluation for human reading
        eval_str = ""
        if eval_data["type"] == "cp":
            score = eval_data["value"] / 100.0
            eval_str = f"{'+' if score > 0 else ''}{score}"
        else:
            eval_str = f"M{eval_data['value']}"

        return {
            "move": move,
            "evaluation": eval_str,
            "depth": self.depth,
            "raw_eval": eval_data
        }

    def get_evaluation(self, fen: str) -> str:
        if not self.engine:
            return "n/a"
        self.engine.set_fen_position(fen)
        eval_data = self.engine.get_evaluation()
        if eval_data["type"] == "cp":
            return str(eval_data["value"] / 100.0)
        return f"M{eval_data['value']}"
