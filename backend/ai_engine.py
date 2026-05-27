import requests
import json
import re
import os
import datetime
from pydantic import BaseModel, Field, ValidationError
from typing import List, Optional

class AIMoveResponse(BaseModel):
    move: str = Field(description="The move in UCI format (e.g., e2e4)")
    thought: str = Field(description="A brief description of your current strategic focus")
    reasoning: str = Field(description="Detailed explanation for why this specific move was chosen")

class AIEngine:
    def __init__(self, model="gemma4:e4b", base_url="http://localhost:11434/api/generate"):
        self.model = model
        self.base_url = base_url
        self.log_file = "ai_debug.log"

    def _log(self, message: str):
        with open(self.log_file, "a", encoding="utf-8") as f:
            timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            f.write(f"\n[{timestamp}] {message}\n")
            f.write("-" * 50 + "\n")

    def get_move(self, fen: str, legal_moves_dict: dict, history: list) -> dict:
        last_10_moves = history[-10:] if history else ["None"]
        
        # Analyze game phase based on piece count
        piece_count = len(re.findall(r'[prnbqkPRNBQK]', fen))
        phase = "Opening/Middlegame" if piece_count > 15 else "Endgame"
        
        # Format the legal moves as "SAN (UCI)" for the prompt
        legal_moves_formatted = [f"{san} (UCI: {uci})" for uci, san in legal_moves_dict.items()]
        uci_only_list = list(legal_moves_dict.keys())
        
        prompt = f"""
### Role
You are a World-Class Chess Grandmaster (ELO 2800+). You are playing a high-stakes match.

### Game Context
- Phase: {phase} (Focus on {'development and center control' if phase == "Opening/Middlegame" else 'king activity and pawn promotion'})
- Current FEN: {fen}
- Last 10 Moves: {', '.join(last_10_moves)}
- ALL Legal Moves with their UCI format:
{', '.join(legal_moves_formatted)}

### Strategic Mandate
1. **Analyze the position**: Look for threats, pins, and hanging pieces.
2. **Consider Candidates**: Identify the top 3 candidate moves from the Legal Moves list. Use the SAN notation to understand what the move does (e.g., Kg8 means King moves to g8).
3. **Select the Winner**: Choose the one that maximizes your advantage or minimizes your deficit.
4. **Validation**: Your final choice MUST be the exact 4 or 5 letter string from the "UCI" part of your chosen move.

### Response Requirements
You MUST return a JSON object with this exact schema:
{{
    "move": "the_chosen_uci_string",
    "thought": "Your high-level strategic goal for this phase",
    "reasoning": "Step-by-step tactical justification for this specific move"
}}

### Constraints
- NO conversational filler.
- NO markdown blocks.
- ONLY valid JSON.
- For the "move" key, you MUST return ONLY the raw UCI string (e.g., "e2e4", "g7g8", "e7e8q"). Do NOT include the SAN notation. Do NOT add "=Q" or any other characters.
"""
        
        self._log(f"PROMPT SENT:\n{prompt}")
        
        try:
            response = requests.post(
                self.base_url,
                json={
                    "model": self.model,
                    "prompt": prompt,
                    "stream": False,
                    "format": "json"
                },
                timeout=90
            )
            response.raise_for_status()
            raw_response = response.json().get("response", "")
            self._log(f"RAW RESPONSE:\n{raw_response}")
            
            move_data = AIMoveResponse.model_validate_json(raw_response)
            
            # Post-validation check: ensure the LLM didn't hallucinate the UCI string
            if move_data.move not in uci_only_list:
                 self._log(f"HALLUCINATION DETECTED: {move_data.move} not in {uci_only_list}")
                 raise ValidationError("Hallucinated move string")
                 
            return move_data.model_dump()
            
        except ValidationError as ve:
            self._log(f"VALIDATION ERROR: {ve}")
            match = re.search(r'([a-h][1-8][a-h][1-8][qrbn]?)', raw_response)
            if match and match.group(1) in uci_only_list:
                return {
                    "move": match.group(1),
                    "thought": "Recovered via regex",
                    "reasoning": "Failed JSON schema but valid move was found in text."
                }
            return None
        except Exception as e:
            self._log(f"COMMUNICATION ERROR: {e}")
            return None

    def get_move_with_retry(self, game_manager, max_retries=3) -> dict:
        history = game_manager.move_history
        attempts = []
        
        for i in range(max_retries):
            fen = game_manager.get_fen()
            
            # Generate SAN -> UCI mapping
            legal_moves_dict = {}
            for move in game_manager.board.legal_moves:
                legal_moves_dict[move.uci()] = game_manager.board.san(move)
            
            ai_data = self.get_move(fen, legal_moves_dict, history)
            
            if not ai_data:
                continue
                
            move_uci = ai_data["move"]
            attempts.append(ai_data)
            
            result = game_manager.make_move(move_uci)
            if result["success"]:
                return {
                    "success": True,
                    "move": move_uci,
                    "thought": ai_data["thought"],
                    "reasoning": ai_data["reasoning"],
                    "attempts": len(attempts),
                    "fen": result["fen"]
                }
            else:
                self._log(f"RETRY {i+1}: AI suggested ILLEGAL move {move_uci}")
        
        # Final fallback
        import random
        legal_moves = game_manager.get_legal_moves()
        if legal_moves:
            fallback_move = random.choice(legal_moves)
            game_manager.make_move(fallback_move)
            return {
                "success": True,
                "move": fallback_move,
                "thought": "Fallback triggered",
                "reasoning": "Model failed to produce a legal move after multiple attempts.",
                "attempts": len(attempts),
                "fen": game_manager.get_fen()
            }
        
        return {"success": False, "error": "AI failed totally"}
