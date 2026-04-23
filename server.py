import asyncio
import websockets
import json

connected_players = set()
waiting_player = None
games = {} 
# game: {
#   id: string,
#   player_x: websocket,
#   player_o: websocket,
#   board: [None]*9,
#   turn: 'X',
#   winner: None
# }

next_game_id = 1

async def handle_connection(websocket):
    global waiting_player, next_game_id
    print(f"Player connected")
    connected_players.add(websocket)
    
    current_game = None
    role = None

    if waiting_player is None:
        waiting_player = websocket
        try:
            await websocket.send(json.dumps({'type': 'waiting_for_opponent'}))
        except websockets.exceptions.ConnectionClosed:
            pass
    else:
        game_id = str(next_game_id)
        next_game_id += 1
        player_x = waiting_player
        player_o = websocket
        waiting_player = None
        
        games[game_id] = {
            'id': game_id,
            'player_x': player_x,
            'player_o': player_o,
            'board': [None] * 9,
            'turn': 'X',
            'winner': None
        }
        
        try:
            await player_x.send(json.dumps({'type': 'match_found', 'role': 'X'}))
            await player_o.send(json.dumps({'type': 'match_found', 'role': 'O'}))
        except websockets.exceptions.ConnectionClosed:
            # Handle early disconnect
            pass
            
    try:
        async for message in websocket:
            data = json.loads(message)
            
            # Find the game
            for gid, g in games.items():
                if g['player_x'] == websocket or g['player_o'] == websocket:
                    current_game = g
                    role = 'X' if g['player_x'] == websocket else 'O'
                    break
                    
            if not current_game:
                continue

            if data['type'] == 'move':
                if current_game['winner'] is not None:
                    continue
                if current_game['turn'] != role:
                    continue
                    
                idx = data['index']
                if current_game['board'][idx] is None:
                    current_game['board'][idx] = role
                    current_game['turn'] = 'O' if role == 'X' else 'X'
                    
                    winner = check_winner(current_game['board'])
                    
                    if winner:
                        current_game['winner'] = winner
                    elif None not in current_game['board']:
                        current_game['winner'] = 'Draw'
                        
                    await broadcast_gameState(current_game)

            elif data['type'] == 'rematch':
                # Just quick reset for demo
                current_game['board'] = [None] * 9
                current_game['turn'] = 'X'
                current_game['winner'] = None
                await broadcast_gameState(current_game)
                
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        print("Player disconnected")
        connected_players.remove(websocket)
        if waiting_player == websocket:
            waiting_player = None
            
        # Clean up game and notify opponent
        for gid, g in list(games.items()):
            if g['player_x'] == websocket or g['player_o'] == websocket:
                opponent = g['player_o'] if g['player_x'] == websocket else g['player_x']
                if opponent in connected_players:
                    try:
                        await opponent.send(json.dumps({'type': 'opponent_disconnected'}))
                    except:
                        pass
                del games[gid]

async def broadcast_gameState(game):
    state = {
        'type': 'game_state',
        'board': game['board'],
        'turn': game['turn'],
        'winner': game['winner']
    }
    msg = json.dumps(state)
    for p in [game['player_x'], game['player_o']]:
        try:
            await p.send(msg)
        except websockets.exceptions.ConnectionClosed:
            pass

def check_winner(board):
    win_states = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8], # Rows
        [0, 3, 6], [1, 4, 7], [2, 5, 8], # Cols
        [0, 4, 8], [2, 4, 6]             # Diagonals
    ]
    for state in win_states:
        if board[state[0]] and board[state[0]] == board[state[1]] == board[state[2]]:
            return board[state[0]]
    return None

async def main():
    print("Starting WebSocket Server on ws://localhost:8080")
    async with websockets.serve(handle_connection, "localhost", 8080):
        await asyncio.Future()  # run forever

if __name__ == "__main__":
    asyncio.run(main())
