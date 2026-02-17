# BrainBolt – Adaptive Quiz Engine ⚡

## 📌 Overview

BrainBolt is a full-stack adaptive quiz system that dynamically adjusts question difficulty based on user performance.

The system prevents difficulty “ping-pong” using a confidence-based hysteresis model and ensures stable progression through streak tracking, accuracy weighting, and decay mechanisms.

This project was built as a production-ready adaptive learning engine.

---

## 🧠 Key Features

- Adaptive difficulty (range 1–10)
- Confidence-based difficulty stabilization
- Streak tracking with decay
- Accuracy-weighted scoring
- Idempotent answer submissions
- Rate limiting (anti-abuse)
- Leaderboard (Top 5)
- Metrics dashboard
- Session persistence
- Timer with auto-submit
- No repeated questions per user

---

## 🏗 Tech Stack

### Backend
- Node.js
- Express
- SQLite
- express-rate-limit

### Frontend
- Next.js (App Router)
- React
- TailwindCSS

---

## ⚙️ Adaptive Algorithm

### 1️⃣ Confidence-Based Difficulty Control

Instead of changing difficulty immediately after every answer, the system uses a confidence band:

- Correct → confidence +1
- Wrong → confidence -1
- If confidence ≥ 2 → difficulty++
- If confidence ≤ -2 → difficulty--
- Otherwise → difficulty remains stable

This prevents rapid oscillation between difficulty levels.

---

### 2️⃣ Score Calculation
base = difficulty * 10
multiplier = min(1 + (streak * 0.2), 2.5)
accuracyBoost = accuracy > 75% ? 1.1 : 1

score = base * multiplier * accuracyBoost

- Streak multiplier capped at 2.5x
- Accuracy boost rewards consistent performance

---

### 3️⃣ Streak Decay

If the user is inactive for more than 5 minutes:
streak = floor(streak / 2)

Prevents inflated streaks due to inactivity.

---

## 🔐 Consistency & Safety

### Idempotency

Each answer submission requires an `idempotencyKey`.

If the same key is sent again:
- The server ignores duplicate submission.
- Score and streak are not double-counted.

---

### Rate Limiting

- 100 requests per minute per IP
- Prevents abuse and brute-force attempts

---

### Strong Consistency

All updates happen synchronously in SQLite.
No eventual consistency.
State versioning ensures safe concurrent updates.

---

## 📊 API Endpoints

### POST `/create-user`
Creates a new quiz session.

---

### GET `/next-question?userId=ID`
Returns next question for the user.

---

### POST `/submit-answer`
Body:
{
userId,
questionId,
answer,
idempotencyKey
}

---

### GET `/metrics?userId=ID`
Returns:
- difficulty
- streak
- maxStreak
- score
- attempts
- correct
- accuracy

---

### GET `/leaderboard/score`
Returns top 5 users by score.

---

## 🗄 Database Schema

### users
- id
- created_at

### questions
- id
- difficulty
- prompt
- choices
- correct_answer

### user_state
- user_id
- current_difficulty
- streak
- max_streak
- confidence
- total_score
- total_attempts
- total_correct
- state_version
- last_answer_at

### answer_log
- id
- user_id
- question_id
- correct
- score_delta
- idempotency_key
- created_at

---

## 🚀 How to Run

### Backend
cd backend
rm quiz.db
npm install
node index.js


---

### Frontend
cd frontend
npm install
npm run dev


---

## 🐳 Docker (Optional)
docker compose up --build

---

## 📈 Future Improvements

- Category-based adaptive learning
- Rolling accuracy window
- Multiplayer mode
- Redis caching
- Admin panel for question management

---

## 🎯 Conclusion

BrainBolt demonstrates a stable, production-grade adaptive learning system using confidence hysteresis, streak modeling, and accuracy-based scoring while maintaining strong consistency and idempotent operations.



