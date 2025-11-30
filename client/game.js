const CANVAS_SIZE = 600;
const GRID_SIZE = 20;
const CELL_SIZE = CANVAS_SIZE / GRID_SIZE;

let socket;
let playerId;
let playerColor;
let currentRoom;
let playerName;
let gameState = null;
let playersInfo = new Map();

// DOM Elements
const menu = document.getElementById('menu');
const game = document.getElementById('game');
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const joinBtn = document.getElementById('joinBtn');
const leaveBtn = document.getElementById('leaveBtn');
const playerNameInput = document.getElementById('playerName');
const roomIdInput = document.getElementById('roomId');
const scoreDisplay = document.getElementById('score');
const roomInfo = document.getElementById('roomInfo');
const playersList = document.getElementById('playersList');

canvas.width = CANVAS_SIZE;
canvas.height = CANVAS_SIZE;

// Initialize socket connection
function initSocket() {
    // Connect to the backend server on port 8080
    // The browser will connect from the host machine to localhost:8080
    const serverUrl = 'http://localhost:8080';
    
    socket = io(serverUrl);

    socket.on('connect', () => {
        console.log('Connected to server');
    });

    socket.on('joined', (data) => {
        playerId = data.playerId;
        playerColor = data.color;
        console.log('Joined game as:', playerId);
    });

    socket.on('gameState', (state) => {
        gameState = state;
        render();
        updateScore();
    });

    socket.on('playerJoined', (data) => {
        playersInfo.set(data.playerId, data.playerName);
        updatePlayersList();
    });

    socket.on('playerLeft', (data) => {
        playersInfo.delete(data.playerId);
        updatePlayersList();
    });

    socket.on('disconnect', () => {
        console.log('Disconnected from server');
    });
}

// Join game
joinBtn.addEventListener('click', () => {
    const name = playerNameInput.value.trim();
    const room = roomIdInput.value.trim();

    if (!name || !room) {
        alert('Please enter both name and room ID');
        return;
    }

    playerName = name;
    currentRoom = room;
    playersInfo.set(playerId, playerName);

    if (!socket) {
        initSocket();
    }

    socket.emit('joinGame', {
        roomId: room,
        playerName: name
    });

    menu.classList.add('hidden');
    game.classList.remove('hidden');
    roomInfo.textContent = `Room: ${room}`;
});

// Leave game
leaveBtn.addEventListener('click', () => {
    if (socket) {
        socket.disconnect();
        socket = null;
    }

    game.classList.add('hidden');
    menu.classList.remove('hidden');
    gameState = null;
    playersInfo.clear();
    playerNameInput.value = '';
});

// Keyboard controls
document.addEventListener('keydown', (e) => {
    if (!socket || !gameState) return;

    let direction = null;

    switch(e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
            direction = { x: 0, y: -1 };
            e.preventDefault();
            break;
        case 'ArrowDown':
        case 's':
        case 'S':
            direction = { x: 0, y: 1 };
            e.preventDefault();
            break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
            direction = { x: -1, y: 0 };
            e.preventDefault();
            break;
        case 'ArrowRight':
        case 'd':
        case 'D':
            direction = { x: 1, y: 0 };
            e.preventDefault();
            break;
    }

    if (direction) {
        socket.emit('changeDirection', direction);
    }
});

// Render game
function render() {
    if (!gameState) return;

    // Clear canvas
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Draw grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= GRID_SIZE; i++) {
        ctx.beginPath();
        ctx.moveTo(i * CELL_SIZE, 0);
        ctx.lineTo(i * CELL_SIZE, CANVAS_SIZE);
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(0, i * CELL_SIZE);
        ctx.lineTo(CANVAS_SIZE, i * CELL_SIZE);
        ctx.stroke();
    }

    // Draw food
    const food = gameState.food;
    ctx.fillStyle = '#FFD93D';
    ctx.beginPath();
    ctx.arc(
        food.x * CELL_SIZE + CELL_SIZE / 2,
        food.y * CELL_SIZE + CELL_SIZE / 2,
        CELL_SIZE / 2 - 2,
        0,
        Math.PI * 2
    );
    ctx.fill();

    // Draw snakes
    for (const [id, snake] of Object.entries(gameState.snakes)) {
        if (!snake.alive) {
            ctx.globalAlpha = 0.3;
        }

        // Draw body
        snake.body.forEach((segment, index) => {
            ctx.fillStyle = snake.color;
            
            if (index === 0) {
                // Head - larger and with eyes
                ctx.fillRect(
                    segment.x * CELL_SIZE + 1,
                    segment.y * CELL_SIZE + 1,
                    CELL_SIZE - 2,
                    CELL_SIZE - 2
                );
                
                // Eyes
                ctx.fillStyle = 'white';
                ctx.fillRect(
                    segment.x * CELL_SIZE + 4,
                    segment.y * CELL_SIZE + 4,
                    4,
                    4
                );
                ctx.fillRect(
                    segment.x * CELL_SIZE + CELL_SIZE - 8,
                    segment.y * CELL_SIZE + 4,
                    4,
                    4
                );
            } else {
                // Body segments
                ctx.fillRect(
                    segment.x * CELL_SIZE + 2,
                    segment.y * CELL_SIZE + 2,
                    CELL_SIZE - 4,
                    CELL_SIZE - 4
                );
            }
        });

        ctx.globalAlpha = 1.0;
    }
}

// Update score display
function updateScore() {
    if (!gameState || !playerId) return;
    
    const mySnake = gameState.snakes[playerId];
    if (mySnake) {
        scoreDisplay.textContent = `Score: ${mySnake.score}`;
        
        if (!mySnake.alive) {
            scoreDisplay.textContent += ' - DEAD';
        }
    }
}

// Update players list
function updatePlayersList() {
    if (!gameState) return;

    playersList.innerHTML = '';
    
    for (const [id, snake] of Object.entries(gameState.snakes)) {
        const playerDiv = document.createElement('div');
        playerDiv.className = 'player-tag';
        
        const colorSpan = document.createElement('span');
        colorSpan.className = 'player-color';
        colorSpan.style.backgroundColor = snake.color;
        
        const nameSpan = document.createElement('span');
        const name = playersInfo.get(id) || 'Player';
        nameSpan.textContent = `${name} (${snake.score})`;
        
        if (!snake.alive) {
            nameSpan.textContent += ' ☠️';
        }
        
        playerDiv.appendChild(colorSpan);
        playerDiv.appendChild(nameSpan);
        playersList.appendChild(playerDiv);
    }
}

// Start rendering loop
function gameLoop() {
    if (gameState) {
        render();
    }
    requestAnimationFrame(gameLoop);
}

gameLoop();
