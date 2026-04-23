const setupScreen = document.getElementById('setup-screen');
const gameScreen = document.getElementById('game-screen');
const connectBtn = document.getElementById('connect-btn');
const rematchBtn = document.getElementById('rematch-btn');
const statusMessage = document.getElementById('status-message');
const cells = document.querySelectorAll('.cell');
const playerMeBadge = document.getElementById('player-me');
const playerOppBadge = document.getElementById('player-opponent');
const myRoleSpan = document.getElementById('my-role');
const oppRoleSpan = document.getElementById('opp-role');
const gameControls = document.getElementById('game-controls');

let ws;
let myRole = null;
let currentTurn = 'X';
let gameActive = false;
let boardState = Array(9).fill(null);

function connectWebSocket() {
    statusMessage.innerText = "Connecting to server...";
    statusMessage.style.color = "var(--text-muted)";
    
    ws = new WebSocket('ws://localhost:8080');

    ws.onopen = () => {
        statusMessage.innerText = "Connected to Server. Ready to play!";
        connectBtn.disabled = false;
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        switch (data.type) {
            case 'waiting_for_opponent':
                statusMessage.innerText = "Waiting for an opponent to join...";
                statusMessage.style.color = "var(--primary)";
                break;

            case 'match_found':
                myRole = data.role;
                myRoleSpan.innerText = myRole;
                oppRoleSpan.innerText = myRole === 'X' ? 'O' : 'X';
                
                // Adjust colors based on role
                if (myRole === 'O') {
                    myRoleSpan.style.color = 'var(--secondary)';
                    oppRoleSpan.style.color = 'var(--primary)';
                }

                statusMessage.innerText = "Match found! Game starting...";
                
                setTimeout(() => {
                    setupScreen.classList.remove('active');
                    setTimeout(() => {
                        setupScreen.classList.add('hidden');
                        gameScreen.classList.remove('hidden');
                        setTimeout(() => gameScreen.classList.add('active'), 50);
                    }, 500);
                }, 1000);
                
                gameActive = true;
                updateTurnUI();
                break;

            case 'game_state':
                boardState = data.board;
                currentTurn = data.turn;
                updateBoard();
                
                if (data.winner) {
                    gameActive = false;
                    handleGameOver(data.winner);
                } else {
                    updateTurnUI();
                }
                break;

            case 'opponent_disconnected':
                statusMessage.innerText = "Opponent disconnected.";
                statusMessage.style.color = "var(--secondary)";
                gameActive = false;
                setTimeout(resetToSetup, 3000);
                break;
        }
    };

    ws.onclose = () => {
        statusMessage.innerText = "Disconnected from server. Retrying...";
        statusMessage.style.color = "var(--secondary)";
        connectBtn.disabled = true;
        setTimeout(connectWebSocket, 3000);
    };
    
    ws.onerror = () => {
        statusMessage.innerText = "Server Error. Ensure backend is running.";
    };
}

function updateTurnUI() {
    if (!gameActive) return;

    if (currentTurn === myRole) {
        statusMessage.innerText = "Your Turn";
        statusMessage.style.color = "var(--primary)";
        playerMeBadge.classList.add('active-turn');
        playerOppBadge.classList.remove('active-turn');
    } else {
        statusMessage.innerText = "Opponent's Turn";
        statusMessage.style.color = "var(--secondary)";
        playerOppBadge.classList.add('active-turn');
        playerMeBadge.classList.remove('active-turn');
    }
}

function updateBoard() {
    cells.forEach((cell, index) => {
        const val = boardState[index];
        cell.innerText = val || '';
        
        // Remove old classes
        cell.classList.remove('x', 'o', 'win');
        
        if (val) {
            cell.classList.add(val.toLowerCase());
        }
    });
}

function handleGameOver(winner) {
    playerMeBadge.classList.remove('active-turn');
    playerOppBadge.classList.remove('active-turn');
    
    if (winner === 'Draw') {
        statusMessage.innerText = "It's a Draw!";
        statusMessage.style.color = "var(--text-main)";
    } else {
        if (winner === myRole) {
            statusMessage.innerText = "You Won! 🎉";
            statusMessage.style.color = "var(--primary)";
        } else {
            statusMessage.innerText = "You Lost. 😔";
            statusMessage.style.color = "var(--secondary)";
        }
        highlightWinner(winner);
    }
    
    gameControls.classList.remove('hidden');
}

function highlightWinner(winner) {
    // Simple highlight check locally to not wait for server payload logic for line
    const win_states = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
    ];
    
    for (let state of win_states) {
        if (boardState[state[0]] === winner && 
            boardState[state[1]] === winner && 
            boardState[state[2]] === winner) {
            cells[state[0]].classList.add('win');
            cells[state[1]].classList.add('win');
            cells[state[2]].classList.add('win');
            break;
        }
    }
}

function resetToSetup() {
    gameScreen.classList.remove('active');
    setTimeout(() => {
        gameScreen.classList.add('hidden');
        setupScreen.classList.remove('hidden');
        gameControls.classList.add('hidden');
        setTimeout(() => setupScreen.classList.add('active'), 50);
        
        // Reset local state
        boardState = Array(9).fill(null);
        updateBoard();
        myRole = null;
        statusMessage.innerText = "Connected to Server. Ready to play!";
        statusMessage.style.color = "var(--text-muted)";
    }, 500);
}

// Event Listeners
cells.forEach(cell => {
    cell.addEventListener('click', () => {
        if (!gameActive || currentTurn !== myRole) return;
        
        const index = parseInt(cell.getAttribute('data-index'));
        if (boardState[index] === null) {
            ws.send(JSON.stringify({ type: 'move', index: index }));
        }
    });
});

connectBtn.addEventListener('click', () => {
    // Force a re-connect attempt if already clicked or simulate "find match" intent
    // Actually the logic is if server is ready, we just wait. The python server adds on connection.
    // In our python script, connecting means joining queue.
    // So "Find Match" essentially is just updating the UI since we connected earlier, or we can reconnect.
    // For simplicity, we can close and reconnect to trigger game join.
    if (ws.readyState === WebSocket.OPEN) {
        // we're already connected, server put us in queue.
        statusMessage.innerText = "Waiting for an opponent to join...";
    }
});

rematchBtn.addEventListener('click', () => {
    ws.send(JSON.stringify({ type: 'rematch' }));
    gameControls.classList.add('hidden');
    gameActive = true;
});

// Initialize
connectBtn.disabled = true;
connectWebSocket();
