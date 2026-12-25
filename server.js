// ARENA 7 - Prototype serveur 1v1 en ligne (salons par code)
// Serveur autoritaire : il simule le match, les clients envoient seulement leurs touches.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TICK_MS = 33;               // environ 30 images par seconde côté serveur
const MATCH_SECONDS = 120;        // match prototype : 2 minutes
const FIELD = { w: 100, h: 56 };  // terrain en unités de jeu (40 m x 20 m ramenés à 100 x 56)
const GOAL_HALF = 7;              // demi-hauteur du but
const PLAYER_R = 1.8;
const BALL_R = 0.9;
const PLAYER_SPEED = 26;          // unités par seconde
const SHOT_SPEED = 62;
const PASS_SPEED = 44;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    const file = path.join(__dirname, 'public', 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(500); return res.end('index.html introuvable'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  } else if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  } else {
    res.writeHead(404); res.end('Introuvable');
  }
});

const wss = new WebSocketServer({ server });
const rooms = new Map(); // code -> room

function makeCode() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0, 1 (confusions)
  let code;
  do {
    code = Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function newPlayer(side) {
  return {
    side, // 0 = gauche (attaque vers la droite), 1 = droite
    x: side === 0 ? 30 : 70, y: FIELD.h / 2,
    vx: 0, vy: 0,
    input: { up: false, down: false, left: false, right: false, shoot: false },
    shootCooldown: 0,
    connected: true,
  };
}

function newRoom(code) {
  return {
    code,
    players: [null, null], // sockets indexées par côté
    state: 'waiting',      // waiting | playing | finished
    timeLeft: MATCH_SECONDS,
    score: [0, 0],
    ball: { x: FIELD.w / 2, y: FIELD.h / 2, vx: 0, vy: 0, owner: null },
    actors: [newPlayer(0), newPlayer(1)],
    lastGoal: null,
    message: 'En attente du deuxième joueur…',
  };
}

function resetKickoff(room, concedingSide) {
  // Remise en jeu au centre, balle au joueur qui vient d'encaisser
  room.actors = [newPlayer(0), newPlayer(1)];
  room.ball = { x: FIELD.w / 2, y: FIELD.h / 2, vx: 0, vy: 0, owner: concedingSide };
  const a = room.actors[concedingSide];
  a.x = FIELD.w / 2 + (concedingSide === 0 ? -3 : 3);
  a.y = FIELD.h / 2;
}

function publicState(room) {
  return {
    type: 'state',
    code: room.code,
    state: room.state,
    timeLeft: Math.ceil(room.timeLeft),
    score: room.score,
    message: room.message,
    ball: { x: +room.ball.x.toFixed(2), y: +room.ball.y.toFixed(2), owner: room.ball.owner },
    players: room.actors.map((a, i) => ({
      side: i, x: +a.x.toFixed(2), y: +a.y.toFixed(2),
      connected: !!room.players[i],
    })),
  };
}

function broadcast(room) {
  const msg = JSON.stringify(publicState(room));
  for (const ws of room.players) {
    if (ws && ws.readyState === 1) ws.send(msg);
  }
}

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function tickRoom(room, dt) {
  if (room.state !== 'playing') return;
  room.timeLeft -= dt;
  if (room.timeLeft <= 0) {
    room.timeLeft = 0;
    room.state = 'finished';
    room.message = room.score[0] === room.score[1]
      ? 'Match nul !'
      : `Victoire du joueur ${room.score[0] > room.score[1] ? 'gauche' : 'droit'} !`;
    broadcast(room);
    return;
  }

  // Déplacements
  for (const a of room.actors) {
    let dx = (a.input.right ? 1 : 0) - (a.input.left ? 1 : 0);
    let dy = (a.input.down ? 1 : 0) - (a.input.up ? 1 : 0);
    const len = Math.hypot(dx, dy) || 1;
    a.vx = (dx / len) * PLAYER_SPEED * (dx || dy ? 1 : 0);
    a.vy = (dy / len) * PLAYER_SPEED * (dx || dy ? 1 : 0);
    a.x = clamp(a.x + a.vx * dt, PLAYER_R, FIELD.w - PLAYER_R);
    a.y = clamp(a.y + a.vy * dt, PLAYER_R, FIELD.h - PLAYER_R);
    a.shootCooldown = Math.max(0, a.shootCooldown - dt);
  }

  const ball = room.ball;
  if (ball.owner !== null) {
    const owner = room.actors[ball.owner];
    const dir = owner.side === 0 ? 1 : -1;
    ball.x = owner.x + dir * (PLAYER_R + BALL_R);
    ball.y = owner.y;

    // Tir : vers le but adverse, visée verticale selon haut/bas
    if (owner.input.shoot && owner.shootCooldown === 0) {
      const aimY = (owner.input.up ? -1 : 0) + (owner.input.down ? 1 : 0);
      ball.vx = dir * SHOT_SPEED;
      ball.vy = aimY * SHOT_SPEED * 0.45;
      ball.owner = null;
      owner.shootCooldown = 0.6;
    }

    // Interception / ceinturage simplifié : l'adversaire touche le porteur
    if (ball.owner !== null) {
      const opp = room.actors[1 - ball.owner];
      const d = Math.hypot(opp.x - owner.x, opp.y - owner.y);
      if (d < PLAYER_R * 2 + 0.4 && opp.shootCooldown === 0) {
        ball.owner = opp.side;
        opp.shootCooldown = 0.8;
        owner.shootCooldown = 0.8;
        room.message = 'Balle récupérée !';
      }
    }
  } else {
    // Balle libre : physique simple avec frottement
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.vx *= 0.985; ball.vy *= 0.985;

    // Rebond haut/bas
    if (ball.y < BALL_R) { ball.y = BALL_R; ball.vy = Math.abs(ball.vy); }
    if (ball.y > FIELD.h - BALL_R) { ball.y = FIELD.h - BALL_R; ball.vy = -Math.abs(ball.vy); }

    // Buts et rebonds sur les lignes de fond
    const inGoalMouth = Math.abs(ball.y - FIELD.h / 2) <= GOAL_HALF;
    if (ball.x <= BALL_R) {
      if (inGoalMouth) return goal(room, 1);
      ball.x = BALL_R; ball.vx = Math.abs(ball.vx) * 0.7;
    }
    if (ball.x >= FIELD.w - BALL_R) {
      if (inGoalMouth) return goal(room, 0);
      ball.x = FIELD.w - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.7;
    }

    // Ramassage
    for (const a of room.actors) {
      const d = Math.hypot(a.x - ball.x, a.y - ball.y);
      const speed = Math.hypot(ball.vx, ball.vy);
      if (d < PLAYER_R + BALL_R && speed < PASS_SPEED) {
        ball.owner = a.side;
        ball.vx = 0; ball.vy = 0;
        break;
      }
    }
    // Balle presque arrêtée au centre : personne ne la prend, elle reste jouable
  }
  broadcast(room);
}

function goal(room, scorerSide) {
  room.score[scorerSide] += 1;
  room.message = `But du joueur ${scorerSide === 0 ? 'gauche' : 'droit'} !`;
  resetKickoff(room, 1 - scorerSide);
  broadcast(room);
}

setInterval(() => {
  for (const room of rooms.values()) tickRoom(room, TICK_MS / 1000);
}, TICK_MS);

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.side = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (msg.type === 'create') {
      const code = makeCode();
      const room = newRoom(code);
      rooms.set(code, room);
      room.players[0] = ws;
      ws.roomCode = code; ws.side = 0;
      ws.send(JSON.stringify({ type: 'created', code, side: 0 }));
      broadcast(room);
    } else if (msg.type === 'join') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return ws.send(JSON.stringify({ type: 'error', message: 'Salon introuvable. Vérifie le code.' }));
      const free = room.players[0] ? (room.players[1] ? -1 : 1) : 0;
      if (free === -1) return ws.send(JSON.stringify({ type: 'error', message: 'Salon plein (2 joueurs maximum pour le prototype).' }));
      room.players[free] = ws;
      ws.roomCode = code; ws.side = free;
      ws.send(JSON.stringify({ type: 'joined', code, side: free }));
      if (room.players[0] && room.players[1] && room.state === 'waiting') {
        room.state = 'playing';
        room.message = 'Match lancé, bon jeu !';
        resetKickoff(room, 0);
      }
      broadcast(room);
    } else if (msg.type === 'input') {
      const room = rooms.get(ws.roomCode);
      if (!room || ws.side === null) return;
      const a = room.actors[ws.side];
      a.input = {
        up: !!msg.up, down: !!msg.down, left: !!msg.left, right: !!msg.right,
        shoot: !!msg.shoot,
      };
    } else if (msg.type === 'rematch') {
      const room = rooms.get(ws.roomCode);
      if (!room || room.state !== 'finished') return;
      room.score = [0, 0];
      room.timeLeft = MATCH_SECONDS;
      room.state = 'playing';
      room.message = 'Revanche !';
      resetKickoff(room, 0);
      broadcast(room);
    }
  });

  ws.on('close', () => {
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    room.players[ws.side] = null;
    if (!room.players[0] && !room.players[1]) {
      rooms.delete(room.code);
    } else {
      if (room.state === 'playing') {
        room.state = 'waiting';
        room.message = 'Un joueur est parti, en attente…';
      }
      broadcast(room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`ARENA 7 serveur 1v1 en écoute sur le port ${PORT}`);
});
