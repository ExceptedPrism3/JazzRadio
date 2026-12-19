# 🎷 JazzRadio

![Banner](preview/JazzRadio.gif)

![Node.js](https://img.shields.io/badge/Node.js-v20+-green?style=for-the-badge&logo=node.js)
![Discord.js](https://img.shields.io/badge/Discord.js-v14-blue?style=for-the-badge&logo=discord)
![License](https://img.shields.io/badge/License-AGPL_v3-red?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)
![Code Style](https://img.shields.io/badge/Code_Style-Prettier-ff69b4?style=for-the-badge&logo=prettier)
![Genre](https://img.shields.io/badge/Genre-Smooth_Jazz-purple?style=for-the-badge&logo=applemusic)
![Uptime](https://img.shields.io/badge/Uptime-24%2F7-blue?style=for-the-badge)
![Quality](https://img.shields.io/badge/Quality-High_Definition-orange?style=for-the-badge)

**JazzRadio** is a 24/7 Discord bot dedicated to streaming smooth, high-quality Jazz music. Built with `discord.js` v14 and `@discordjs/voice` (with DAVE E2EE support).

## 🌟 Features

- **24/7 Streaming**: Continuous smooth Jazz stream.
- **Shared Audio Pipeline**: Uses a single shared `AudioPlayer` and one FFmpeg (`libopus`) process across all servers for low CPU, RAM, and bandwidth usage.
- **Resilient Auto-Reconnect & Watchdog**: FFmpeg inline HTTP reconnect flags, a 24/7 voice watchdog supervisor with permission checks and exponential backoff, proper kick/move detection, and SQLite (WAL) persistence across restarts.
- **Easy Control**: Interactive **Stop Button** 🛑 and slash commands.
- **Owner Telemetry**: Private `/stats` dashboard with per-guild live stream status, restricted to the bot owner.
- **Custom Status**: Rotates through legendary Jazz artists.
- **Daily Log Rotation**: Writes dated logs under `logs/` and automatically prunes files older than 14 days.

## 📁 Project Structure

```
JazzRadio/
├── .env.example              # Environment variables template
├── config.json               # Radio stream URL and rotation configuration
├── eslint.config.js          # ESLint 10 flat configuration
├── package.json              # Project metadata, dependencies, and scripts
├── scripts/
│   └── deploy-commands.js    # Slash command registration script
├── src/
│   ├── index.js              # Application entrypoint & client loader
│   ├── commands/             # Slash command definitions
│   │   ├── help.js
│   │   ├── info.js
│   │   ├── ping.js
│   │   ├── play.js
│   │   ├── stats.js
│   │   ├── stop.js
│   │   ├── uptime.js
│   │   └── vote.js
│   ├── events/               # Discord client event handlers
│   │   ├── interactionCreate.js
│   │   └── ready.js
│   └── utils/                # Core utilities
│       ├── database.js
│       ├── logger.js
│       ├── player.js
│       ├── statusRotator.js
│       └── watchdog.js
├── data/                     # SQLite database storage (jazz.db)
└── logs/                     # Daily rotated log files
```

## 🛠️ Installation

### Prerequisites

- **Node.js v20.19+** (v22+ recommended)
- **npm**
- **FFmpeg** (with `libopus` support recommended)

### Linux (Ubuntu/Debian) Requirements

```bash
sudo apt-get update
sudo apt-get install -y build-essential python3 ffmpeg
```

### Setup Steps

1. **Clone the repository:**

    ```bash
    git clone https://github.com/ExceptedPrism3/JazzRadio.git
    cd JazzRadio
    ```

2. **Install dependencies:**

    ```bash
    npm ci --omit=dev
    ```

3. **Create a `.env` file:**

    ```bash
    cp .env.example .env
    ```

    Fill in your `TOKEN`, `CLIENT_ID`, `VOTE_LINK`, and `INVITE_LINK`.

4. **Configure the bot (Optional):**
   Edit `config.json` to customize status messages or the radio stream URL.

5. **Register Slash Commands:**

    ```bash
    npm run deploy
    ```

6. **Run the bot:**

    ```bash
    # For development
    npm start

    # For production (recommended)
    pm2 start src/index.js --name jazzradio
    ```

## 🎮 Commands

- **/play** - 🎷 Start playing the Jazz stream in your voice channel.
- **/stop** - 🛑 Stop the radio and leave the channel.
- **/ping** - 🏓 Check WebSocket and roundtrip latency.
- **/uptime** - ⏰ Check how long the bot has been running.
- **/info** - ℹ️ Get information about the bot.
- **/vote** - 📊 Get voting and server invite links.
- **/help** - ❓ List all available commands.
- **/stats** - 👑 View detailed bot, system, and per-guild stream telemetry *(Owner only)*.

## 🤝 Contribution

We welcome contributions! Feel free to fork this project, submit issues, or create pull requests.

1. Fork the repository.
2. Create a new branch (`git checkout -b feature-branch`).
3. Run `npm run lint` to verify code style.
4. Commit and push your changes.
5. Open a Pull Request.

## 📜 License

This project is licensed under the **GNU AGPL v3** License - see the **[LICENSE](LICENSE)** file for details.

## ✉️ Contact

For any questions or feedback, please reach out over the **[Discord Support Server](https://discord.gg/MfR5mcpVfX)** or open an **[Issue](https://github.com/ExceptedPrism3/JazzRadio/issues)** on GitHub.

---

Made with ❤️ by **Prism3**
