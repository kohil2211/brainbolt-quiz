Low-Level Design – BrainBolt Adaptive Quiz Engine
1. System Architecture
Client (Next.js) → REST API (Express) → SQLite Database
All user state is stored server-side to maintain strong consistency.

2. Core Design Goals
Stable adaptive difficulty
No oscillation (ping-pong)
Idempotent answer processing
Strong consistency
Abuse protection
Deterministic scoring

3. Database Design
users

Stores session identity.

Column.       	                  Type	                       Purpose
id	                              TEXT	                      Primary key
created_at	                     DATETIME	               Session start time

questions

Column	                          Type
id	                              TEXT
difficulty	                    INTEGER (1–10)
prompt	                          TEXT
choices	                        TEXT (JSON)
correct_answer	                  TEXT

user_state

Column	                            Purpose
current_difficulty	            Adaptive level
streak	                    Consecutive correct answers
max_streak	                    Highest streak
confidence	                   Stabilization variable
total_score	                    Cumulative score
total_attempts	               Questions attempted
total_correct	                Correct answers
state_version	            Prevent race conditions
last_answer_at	                Used for streak decay

answer_log
Stores historical attempts.
Used for:
Idempotency
Accuracy calculation
Non-repeat logic

4. Adaptive Algorithm Design
4.1 Confidence Hysteresis
Instead of instantly changing difficulty:
Correct → confidence +1
Wrong → confidence -1
If confidence ≥ 2 → difficulty++
If confidence ≤ -2 → difficulty--
Else → stay same
This prevents oscillation between levels.

4.2 Difficulty Bounds
Difficulty is clamped between 1 and 10.

4.3 Streak Multiplier
Streak multiplier capped at 2.5x to prevent runaway growth.

4.4 Accuracy Boost
If accuracy > 75% → apply 1.1 multiplier.

4.5 Streak Decay
If inactivity > 5 minutes:
streak = floor(streak / 2)
Prevents artificially inflated streaks.

5. Idempotency Strategy
Each submission requires idempotencyKey.
Flow:
Check if key exists in answer_log.
If exists → ignore duplicate.
Else → process normally.
Guarantees no double scoring.

6. Strong Consistency
SQLite ensures atomic updates.
All state updates occur in single logical transaction.
state_version increments on each answer.
No eventual consistency.

7. Rate Limiting
100 requests per minute per IP.
Protects against brute force or flooding.

8. Edge Case Handling
Duplicate submissions
Difficulty boundaries
Inactivity streak decay
No repeated questions
Timeout treated as wrong answer
Score never negative

9. Scalability Considerations
For future scaling:
Replace SQLite with Postgres
Add Redis caching layer
Use queue for analytics
Horizontal scaling via load balancer