import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import path from "path";

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // Real-time Chat & Presence
  const clients = new Map<WebSocket, { id: string; name: string; color: string; avatar?: string; location?: { lat: number; lng: number; region?: string } }>();

  wss.on("connection", (ws) => {
    const id = Math.random().toString(36).substring(7);
    const names = ["Island Hopper", "Reggae Fan", "Blue Mountain", "Portmore King", "Ochi Queen", "Kingstonian"];
    const colors = ["#FFD700", "#009B3A", "#000000", "#EF3340", "#0077C8"];
    
    const userData: { id: string; name: string; color: string; avatar?: string; location?: { lat: number; lng: number; region?: string } } = {
      id,
      name: names[Math.floor(Math.random() * names.length)],
      color: colors[Math.floor(Math.random() * colors.length)]
    };
    
    clients.set(ws, userData);

    // Broadcast join
    const joinMsg = JSON.stringify({
      type: "user:joined",
      user: userData,
      activeUsers: Array.from(clients.values())
    });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(joinMsg);
      }
    });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        
        if (message.type === "user:location") {
          const current = clients.get(ws);
          if (current) {
            current.location = message.location;
            // Broadcast update
            const updateMsg = JSON.stringify({
              type: "user:updated",
              user: current,
              activeUsers: Array.from(clients.values())
            });
            wss.clients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(updateMsg);
              }
            });
          }
        }

        if (message.type === "user:avatar") {
          const current = clients.get(ws);
          if (current) {
            current.avatar = message.avatar;
            // Broadcast update
            const updateMsg = JSON.stringify({
              type: "user:updated",
              user: current,
              activeUsers: Array.from(clients.values())
            });
            wss.clients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(updateMsg);
              }
            });
          }
        }

        if (message.type === "chat:message") {
          const chatMsg = JSON.stringify({
            type: "chat:message",
            id: Math.random().toString(36).substring(7),
            userId: userData.id,
            userName: userData.name,
            userColor: userData.color,
            userAvatar: userData.avatar,
            text: message.text,
            timestamp: new Date().toISOString()
          });
          
          wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
              client.send(chatMsg);
            }
          });
        }
      } catch (e) {
        console.error("WS message error", e);
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
      const leaveMsg = JSON.stringify({
        type: "user:left",
        userId: id,
        activeUsers: Array.from(clients.values())
      });
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(leaveMsg);
        }
      });
    });
  });

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
