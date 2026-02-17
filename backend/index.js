require("dotenv").config();
const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const rateLimit = require("express-rate-limit");
const crypto = require("crypto");

const app = express();
app.use(cors());
app.use(express.json());

/* =========================
   RATE LIMITING
========================= */
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100
});
app.use(limiter);

/* =========================
   DATABASE
========================= */

const db = new sqlite3.Database("./quiz.db", (err) => {
  if (err) console.error(err.message);
  else console.log("Connected to SQLite database.");
});

db.serialize(() => {

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      difficulty INTEGER,
      prompt TEXT,
      choices TEXT,
      correct_answer TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_state (
      user_id TEXT PRIMARY KEY,
      current_difficulty INTEGER DEFAULT 1,
      streak INTEGER DEFAULT 0,
      max_streak INTEGER DEFAULT 0,
      confidence REAL DEFAULT 0,
      total_score INTEGER DEFAULT 0,
      total_attempts INTEGER DEFAULT 0,
      total_correct INTEGER DEFAULT 0,
      state_version INTEGER DEFAULT 0,
      last_answer_at DATETIME
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS answer_log (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      question_id TEXT,
      correct INTEGER,
      score_delta INTEGER,
      idempotency_key TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

});

/* =========================
   SEED 100 QUESTIONS
========================= */

db.serialize(() => {
  db.run("DELETE FROM questions");

  console.log("Seeding 100 questions...");

  for (let i = 1; i <= 100; i++) {

    const difficulty = Math.ceil(i / 10);

    const a = Math.floor(Math.random() * (difficulty * 20)) + difficulty;
    const b = Math.floor(Math.random() * (difficulty * 15)) + difficulty;

    const correct = a + b;

    const set = new Set([
      correct,
      correct + difficulty,
      correct - difficulty,
      correct + 2
    ]);

    const choices = Array.from(set).map(String);

    db.run(
      `INSERT INTO questions (id, difficulty, prompt, choices, correct_answer)
       VALUES (?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        difficulty,
        `${a} + ${b} = ?`,
        JSON.stringify(choices),
        String(correct)
      ]
    );
  }

  console.log("100 Questions Seeded Successfully 🚀");
});

/* =========================
   HELPER FUNCTION
========================= */

function calculateScore(difficulty, streak, accuracy) {
  const base = difficulty * 10;
  const multiplier = Math.min(1 + streak * 0.2, 2.5);
  const accuracyBoost = accuracy > 0.75 ? 1.1 : 1;
  return Math.floor(base * multiplier * accuracyBoost);
}

/* =========================
   VERSIONED ROUTER
========================= */

const router = express.Router();

/* =========================
   CREATE USER
========================= */

router.post("/quiz/create-user", (req, res) => {

  const userId = crypto.randomUUID();

  db.run(`INSERT INTO users (id) VALUES (?)`, [userId]);
  db.run(`INSERT INTO user_state (user_id) VALUES (?)`, [userId]);

  res.json({ userId });

});

/* =========================
   NEXT QUESTION
========================= */

router.get("/quiz/next", (req, res) => {

  const { userId } = req.query;

  if (!userId)
    return res.status(400).json({ error: "userId required" });

  db.get(
    `SELECT * FROM user_state WHERE user_id = ?`,
    [userId],
    (err, state) => {

      if (!state)
        return res.status(400).json({ error: "User not found" });

      db.get(`
        SELECT * FROM questions
        WHERE difficulty = ?
        AND id NOT IN (
          SELECT question_id FROM answer_log WHERE user_id = ?
        )
        ORDER BY RANDOM()
        LIMIT 1
      `,
      [state.current_difficulty, userId],
      (err, question) => {

        if (!question)
          return res.json({ message: "No more questions at this level" });

        res.json({
          questionId: question.id,
          prompt: question.prompt,
          choices: JSON.parse(question.choices),
          difficulty: state.current_difficulty,
          score: state.total_score,
          streak: state.streak,
          stateVersion: state.state_version
        });

      });

    }
  );

});

/* =========================
   SUBMIT ANSWER
========================= */

router.post("/quiz/answer", (req, res) => {

  const { userId, questionId, answer, idempotencyKey } = req.body;

  if (!idempotencyKey)
    return res.status(400).json({ error: "idempotencyKey required" });

  db.get(
    `SELECT * FROM answer_log WHERE idempotency_key = ?`,
    [idempotencyKey],
    (err, existing) => {

      if (existing)
        return res.json({ message: "Already processed" });

      db.get(
        `SELECT * FROM questions WHERE id = ?`,
        [questionId],
        (err, question) => {

          if (!question)
            return res.status(400).json({ error: "Question not found" });

          db.get(
            `SELECT * FROM user_state WHERE user_id = ?`,
            [userId],
            (err, state) => {

              if (!state)
                return res.status(400).json({ error: "User not found" });

              const isCorrect =
                answer !== "TIMEOUT" &&
                String(question.correct_answer).trim() === String(answer).trim();

              let streak = isCorrect ? state.streak + 1 : 0;

              let confidence = state.confidence;
              let difficulty = state.current_difficulty;

              if (isCorrect) confidence += 1;
              else confidence -= 1;

              if (confidence >= 2) {
                difficulty = Math.min(difficulty + 1, 10);
                confidence = 0;
              }

              if (confidence <= -2) {
                difficulty = Math.max(difficulty - 1, 1);
                confidence = 0;
              }

              const attempts = state.total_attempts + 1;
              const correct = state.total_correct + (isCorrect ? 1 : 0);
              const accuracy = correct / attempts;

              const scoreDelta = isCorrect
                ? calculateScore(difficulty, streak, accuracy)
                : 0;

              db.run(`
                UPDATE user_state
                SET current_difficulty = ?,
                    streak = ?,
                    max_streak = MAX(max_streak, ?),
                    confidence = ?,
                    total_score = total_score + ?,
                    total_attempts = ?,
                    total_correct = ?,
                    state_version = state_version + 1,
                    last_answer_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
              `,
              [
                difficulty,
                streak,
                streak,
                confidence,
                scoreDelta,
                attempts,
                correct,
                userId
              ]);

              db.run(`
                INSERT INTO answer_log
                VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
              `,
              [
                crypto.randomUUID(),
                userId,
                questionId,
                isCorrect ? 1 : 0,
                scoreDelta,
                idempotencyKey
              ]);

              res.json({
                correct: isCorrect,
                correctAnswer: question.correct_answer,
                newDifficulty: difficulty,
                newStreak: streak,
                scoreDelta
              });

            }
          );

        }
      );

    }
  );

});

/* =========================
   METRICS
========================= */

router.get("/quiz/metrics", (req, res) => {

  const { userId } = req.query;

  db.get(
    `SELECT * FROM user_state WHERE user_id = ?`,
    [userId],
    (err, state) => {

      if (!state)
        return res.status(400).json({ error: "User not found" });

      const accuracy =
        state.total_attempts === 0
          ? 0
          : ((state.total_correct / state.total_attempts) * 100).toFixed(2);

      res.json({
        difficulty: state.current_difficulty,
        streak: state.streak,
        maxStreak: state.max_streak,
        score: state.total_score,
        attempts: state.total_attempts,
        correct: state.total_correct,
        accuracy: accuracy + "%"
      });

    }
  );

});

/* =========================
   LEADERBOARD
========================= */

router.get("/leaderboard/score", (req, res) => {
  db.all(`
    SELECT user_id, total_score
    FROM user_state
    ORDER BY total_score DESC
    LIMIT 5
  `, [], (err, rows) => {
    res.json(rows);
  });
});

router.get("/leaderboard/streak", (req, res) => {
  db.all(`
    SELECT user_id, max_streak
    FROM user_state
    ORDER BY max_streak DESC
    LIMIT 5
  `, [], (err, rows) => {
    res.json(rows);
  });
});

app.use("/v1", router);

app.get("/", (req, res) => {
  res.send("BrainBolt Production Backend Running 🚀");
});

app.listen(8000, () => {
  console.log("Server running on 8000 🚀");
});
