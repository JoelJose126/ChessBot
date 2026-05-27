from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from game_manager import GameManager
from ai_engine import AIEngine
from cpu_engine import CPUEngine

app = FastAPI()
game = GameManager()
ai = AIEngine()
cpu = CPUEngine() # Assumes stockfish is in PATH or you can provide full path here

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class MoveRequest(BaseModel):
    move: str

@app.get("/")
async def health_check():
    return {"status": "ok", "message": "Chess Backend is running", "fen": game.get_fen()}

@app.post("/move")
async def make_move(request: MoveRequest):
    result = game.make_move(request.move)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result

@app.post("/ai-move")
async def ai_move():
    # Get evaluation BEFORE AI move
    eval_before = cpu.get_evaluation(game.get_fen())
    
    result = ai.get_move_with_retry(game)
    if not result["success"]:
        raise HTTPException(status_code=500, detail=result["error"])
    
    # Get evaluation AFTER AI move
    eval_after = cpu.get_evaluation(game.get_fen())
    
    # Add evaluation data to response
    result["eval_before"] = eval_before
    result["eval_after"] = eval_after
    return result

@app.post("/cpu-move")
async def cpu_move():
    move_data = cpu.get_move_data(game.get_fen())
    if not move_data:
        raise HTTPException(status_code=500, detail="Stockfish engine not found or failed")
    
    result = game.make_move(move_data["move"])
    if not result["success"]:
        raise HTTPException(status_code=500, detail="CPU generated illegal move")
    
    return {
        "success": True,
        "move": move_data["move"],
        "fen": result["fen"],
        "thought": f"Stockfish Evaluation: {move_data['evaluation']}",
        "reasoning": f"Engine calculated best move at depth {move_data['depth']}."
    }

class ModeRequest(BaseModel):
    mode: str

@app.post("/mode")
async def set_mode(request: ModeRequest):
    return game.set_mode(request.mode)

@app.get("/state")
async def get_state():
    return {
        "fen": game.get_fen(),
        "legal_moves": game.get_legal_moves(),
        "is_checkmate": game.board.is_checkmate(),
        "is_game_over": game.board.is_game_over(),
        "mode": game.mode
    }

@app.post("/reset")
async def reset_game():
    fen = game.reset_game()
    return {"status": "reset", "fen": fen}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
