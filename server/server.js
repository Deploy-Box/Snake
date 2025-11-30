const express = require('express');
const http = require('http');
const socketIO = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 8080;
const GRID_SIZE = 20;
const TICK_RATE = 100; // milliseconds

const games = new Map();
const players = new Map();

class Snake {
  constructor(id, color) {
    this.id = id;
    this.color = color;
    this.body = [{ x: 10, y: 10 }];
    this.direction = { x: 1, y: 0 };
    this.nextDirection = { x: 1, y: 0 };
    this.score = 0;
    this.alive = true;
  }

  move() {
    this.direction = this.nextDirection;
    const head = { ...this.body[0] };
    head.x += this.direction.x;
    head.y += this.direction.y;
    
    // Wrap around edges
    head.x = (head.x + GRID_SIZE) % GRID_SIZE;
    head.y = (head.y + GRID_SIZE) % GRID_SIZE;
    
    this.body.unshift(head);
    return this.body.pop();
  }

  grow() {
    const tail = this.body[this.body.length - 1];
    this.body.push({ ...tail });
    this.score += 10;
  }

  changeDirection(dir) {
    // Prevent reversing
    if (dir.x !== 0 && this.direction.x !== 0) return;
    if (dir.y !== 0 && this.direction.y !== 0) return;
    this.nextDirection = dir;
  }

  checkCollision(snakes) {
    const head = this.body[0];
    
    // Check collision with all snakes (including self)
    for (const snake of snakes) {
      const bodyToCheck = snake.id === this.id ? snake.body.slice(1) : snake.body;
      for (const segment of bodyToCheck) {
        if (head.x === segment.x && head.y === segment.y) {
          return true;
        }
      }
    }
    return false;
  }
}

class Game {
  constructor(roomId) {
    this.roomId = roomId;
    this.snakes = new Map();
    this.food = this.generateFood();
    this.gameLoop = null;
    this.colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8', '#F7DC6F'];
    this.usedColors = new Set();
  }

  addPlayer(playerId, playerName) {
    const color = this.getAvailableColor();
    const snake = new Snake(playerId, color);
    this.snakes.set(playerId, snake);
    return snake;
  }

  removePlayer(playerId) {
    const snake = this.snakes.get(playerId);
    if (snake) {
      this.usedColors.delete(snake.color);
      this.snakes.delete(playerId);
    }
  }

  getAvailableColor() {
    for (const color of this.colors) {
      if (!this.usedColors.has(color)) {
        this.usedColors.add(color);
        return color;
      }
    }
    return '#' + Math.floor(Math.random() * 16777215).toString(16);
  }

  generateFood() {
    let food;
    let valid = false;
    
    while (!valid) {
      food = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE)
      };
      
      valid = true;
      for (const snake of this.snakes.values()) {
        for (const segment of snake.body) {
          if (segment.x === food.x && segment.y === food.y) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }
    }
    
    return food;
  }

  update() {
    const aliveSnakes = Array.from(this.snakes.values()).filter(s => s.alive);
    
    // Move all snakes
    for (const snake of aliveSnakes) {
      snake.move();
    }

    // Check collisions
    for (const snake of aliveSnakes) {
      if (snake.checkCollision(aliveSnakes)) {
        snake.alive = false;
      }
    }

    // Check food consumption
    for (const snake of aliveSnakes) {
      const head = snake.body[0];
      if (head.x === this.food.x && head.y === this.food.y) {
        snake.grow();
        this.food = this.generateFood();
      }
    }

    return this.getState();
  }

  getState() {
    const snakesData = {};
    for (const [id, snake] of this.snakes.entries()) {
      snakesData[id] = {
        body: snake.body,
        color: snake.color,
        score: snake.score,
        alive: snake.alive
      };
    }

    return {
      snakes: snakesData,
      food: this.food
    };
  }

  start() {
    if (this.gameLoop) return;
    
    this.gameLoop = setInterval(() => {
      const state = this.update();
      io.to(this.roomId).emit('gameState', state);
    }, TICK_RATE);
  }

  stop() {
    if (this.gameLoop) {
      clearInterval(this.gameLoop);
      this.gameLoop = null;
    }
  }
}

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  socket.on('joinGame', (data) => {
    const { roomId, playerName } = data;
    socket.join(roomId);
    
    let game = games.get(roomId);
    if (!game) {
      game = new Game(roomId);
      games.set(roomId, game);
    }

    const snake = game.addPlayer(socket.id, playerName);
    players.set(socket.id, { roomId, playerName });

    socket.emit('joined', {
      playerId: socket.id,
      color: snake.color
    });

    io.to(roomId).emit('playerJoined', {
      playerId: socket.id,
      playerName: playerName
    });

    // Start game if this is the first player
    if (game.snakes.size === 1) {
      game.start();
    }

    // Send initial state
    socket.emit('gameState', game.getState());
  });

  socket.on('changeDirection', (direction) => {
    const playerData = players.get(socket.id);
    if (!playerData) return;

    const game = games.get(playerData.roomId);
    if (!game) return;

    const snake = game.snakes.get(socket.id);
    if (snake && snake.alive) {
      snake.changeDirection(direction);
    }
  });

  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    
    const playerData = players.get(socket.id);
    if (!playerData) return;

    const game = games.get(playerData.roomId);
    if (game) {
      game.removePlayer(socket.id);
      
      io.to(playerData.roomId).emit('playerLeft', {
        playerId: socket.id
      });

      // Stop game if no players left
      if (game.snakes.size === 0) {
        game.stop();
        games.delete(playerData.roomId);
      }
    }

    players.delete(socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
