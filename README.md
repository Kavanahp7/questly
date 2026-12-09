# 🚀 Questly – Level Up Your Everyday

\<p align="center">
&#x20; \<strong>A Gamified Productivity & Habit Tracking Application\</strong>
\</p>

\<p align="center">
&#x20; Turn your everyday goals into exciting quests, build consistent habits, earn rewards, and level up your life.
\</p>

\<p align="center">
&#x20; \<a href="[https://questly-six-topaz.vercel.app/](https://questly-six-topaz.vercel.app/)">🌐 Live Demo\</a> •
&#x20; \<a href="[https://github.com/Kavanahp7/questly](https://github.com/Kavanahp7/questly)">📂 GitHub Repository\</a>
\</p>

---

## 📖 About the Project

**Questly** is a full-stack gamified productivity application designed to make everyday productivity more engaging and rewarding.

Instead of treating tasks and habits as ordinary to-do lists, Questly transforms them into quests. Users can complete daily tasks, earn experience points (XP), progress through levels, unlock achievements, and track their personal growth.

The application combines productivity management with role-playing game (RPG) mechanics to encourage consistency, motivation, and personal development.

Questly also features **QuestBot AI**, an AI-powered assistant that makes the productivity experience more interactive.

## ✨ Key Features

### 🎯 1. Task & Quest Management

- Create and manage personal tasks.
- Organize everyday activities into manageable quests.
- Track task completion.
- Reset daily activities when appropriate.
- Monitor productivity progress.

### ⚡ 2. XP & Level Progression

- Earn XP by completing tasks.
- Progress through different experience levels.
- Track XP requirements for the next level.
- Unlock new progression titles as you advance.

### 🏆 3. Achievements & Rewards

- Earn achievements through productivity milestones.
- Track personal accomplishments.
- Explore rewards and progression-based motivation.
- Make everyday productivity feel rewarding.

### 🤖 4. QuestBot AI

- AI-powered productivity assistant.
- Interact with QuestBot for productivity-related guidance.
- Uses Google's Gemini AI model.
- Maintains a more interactive experience within the application.

### 👤 5. User Accounts & Profiles

- User registration and login.
- Secure password hashing.
- Session-based authentication.
- Personal profile management.
- Persistent user data.

### 📊 6. Productivity Dashboard

- View productivity progress.
- Monitor tasks and achievements.
- Track XP and levels.
- Access important productivity features from one place.

## 🛠️ Tech Stack

Questly is developed using modern frontend and backend technologies.

| Category             | Technologies                 |
| -------------------- | ---------------------------- |
| Frontend             | React 19                     |
| Build Tool           | Vite                         |
| Programming Language | JavaScript                   |
| Backend              | Node.js                      |
| Backend Framework    | Express.js                   |
| Database             | PostgreSQL                   |
| Database Hosting     | Neon                         |
| AI Integration       | Google Gemini API            |
| Authentication       | Session-based authentication |
| Password Security    | bcryptjs                     |
| Icons                | Lucide React                 |
| Frontend Hosting     | Vercel                       |
| Backend Hosting      | Render                       |
| Version Control      | Git & GitHub                 |

## 🏗️ Project Architecture

Questly follows a frontend-backend architecture.

```text
                 QUESTLY APPLICATION
                         |
              +----------+----------+
              |                     |
          FRONTEND                BACKEND
              |                     |
        React + Vite           Node.js + Express
              |                     |
              |              +------+------+
              |              |             |
              |          PostgreSQL     Gemini AI
              |           (Neon)        (QuestBot)
              |              |             |
              +--------------+-------------+
                         |
                   API Communication
```

### Application Structure

```text
questly/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── assets/
│   │   ├── api.js
│   │   └── ...
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── db.js
│   ├── index.js
│   ├── questbot.js
│   ├── progression.js
│   ├── .env.example
│   └── package.json
│
├── package.json
├── .gitignore
└── README.md
```

*Note: The structure above represents the main application organization. Some files and folders may vary as the project evolves.*

## ⚙️ Installation & Setup

Follow these steps to run Questly locally.

### Prerequisites

Make sure you have installed:

- Node.js and npm
- Git
- A PostgreSQL database (Neon or local PostgreSQL)
- A Google Gemini API key

### 1. Clone the Repository

```bash
git clone https://github.com/Kavanahp7/questly.git
```

### 2. Navigate to the Project

```bash
cd questly
```

### 3. Install Root Dependencies

```bash
npm install
```

### 4. Install Frontend Dependencies

```bash
cd client
npm install
cd ..
```

### 5. Install Backend Dependencies

```bash
cd server
npm install
cd ..
```

### 6. Configure Environment Variables

Create a `.env` file inside the `server` folder.

Add the following:

```env
PORT=4000
NODE_ENV=development
DATABASE_URL=your_postgresql_connection_string
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
FRONTEND_URL=http://localhost:5173
```

Create another `.env` file inside the `client` folder:

```env
VITE_API_URL=http://localhost:4000
```

**Important:**

- Replace the database placeholder with your PostgreSQL connection string.
- Add your own Gemini API key.
- Never upload actual `.env` files or API keys to GitHub.
- Keep private credentials on the backend.

### 7. Run the Application

From the root project directory:

```bash
npm run dev
```

This starts the frontend and backend development servers together.

Open the frontend in your browser:

```text
http://localhost:5173
```

## 🌐 Deployment

Questly is deployed using the following services:

| Service             | Platform |
| ------------------- | -------- |
| Frontend            | Vercel   |
| Backend API         | Render   |
| PostgreSQL Database | Neon     |

### Live Application

🌐 **Frontend:** [https://questly-six-topaz.vercel.app/](https://questly-six-topaz.vercel.app/)

⚙️ **Backend API:** [https://questly-api.onrender.com](https://questly-api.onrender.com)

### Deployment Environment Variables

**Render – Backend**

```env
NODE_ENV=production
DATABASE_URL=your_postgresql_connection_string
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
FRONTEND_URL=your_vercel_frontend_url
```

**Vercel – Frontend**

```env
VITE_API_URL=https://questly-api.onrender.com
```

The frontend API configuration uses the backend base URL and appends `/api` for API requests.

## 🔐 Security Considerations

Questly incorporates several security-related practices:

- Password hashing using bcryptjs.
- Session-based user authentication.
- HTTP-only authentication cookies.
- Backend-managed API requests.
- Environment variables for sensitive configuration.
- Cross-Origin Resource Sharing (CORS) configuration.

Never expose database credentials, Gemini API keys, or other private secrets in frontend code or public repositories.

## 🎮 How Questly Works

The main productivity cycle is:

1. Create your personal tasks.
2. Complete your daily quests.
3. Earn experience points.
4. Progress through levels.
5. Unlock achievements and rewards.
6. Continue building productive habits.

**The goal:** Make productivity feel less like a responsibility and more like an adventure.

## 🔮 Future Enhancements

Some potential improvements for future versions include:

- More advanced productivity analytics.
- Additional achievement categories.
- Enhanced habit tracking.
- More personalized AI recommendations.
- Expanded reward and progression systems.
- Improved mobile responsiveness.
- Additional customization options.

## 👩‍💻 Developer

**Developed by Kavana**

Questly was developed as a full-stack application to explore modern web development, database integration, authentication, AI integration, and cloud deployment.

**GitHub:** [https://github.com/Kavanahp7](https://github.com/Kavanahp7)

## 💜 Acknowledgements

- [React](https://react.dev/)
- [Vite](https://vite.dev/)
- [Node.js](https://nodejs.org/)
- [Express.js](https://expressjs.com/)
- [PostgreSQL](https://www.postgresql.org/)
- [Neon](https://neon.com/)
- [Google Gemini](https://ai.google.dev/)
- [Vercel](https://vercel.com/)
- [Render](https://render.com/)

---

\<p align="center">   \<strong>Questly – Level Up Your Everyday. 🚀\</strong>   \<br/>   \<em>Every task is a quest. Every achievement is progress.\</em> \</p>
