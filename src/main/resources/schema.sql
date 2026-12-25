-- ============================================================================
-- LearnHub — Database Schema
-- ============================================================================
-- Target: PostgreSQL 17 (Supabase) — CANONICAL.
-- Also runs on MySQL 8 with the substitutions noted in the "MySQL 8 NOTES"
-- block at the bottom of this file. The schema is intentionally ANSI-flavoured:
--   * surrogate BIGSERIAL PKs
--   * VARCHAR + CHECK constraints instead of native ENUMs (portable)
--   * foreign keys with ON DELETE CASCADE / RESTRICT
--   * composite UNIQUE keys + secondary indexes to avoid N+1-style scans
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. USERS  (students + admins)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            BIGSERIAL PRIMARY KEY,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,                 -- BCrypt ($2a$...)
    full_name     VARCHAR(255) NOT NULL,
    role          VARCHAR(20)  NOT NULL
                     CHECK (role IN ('ROLE_STUDENT', 'ROLE_ADMIN')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role);

-- ---------------------------------------------------------------------------
-- 2. COURSES  (JAVA / JAVASCRIPT / DSA)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
    id            BIGSERIAL PRIMARY KEY,
    title         VARCHAR(255) NOT NULL,
    slug          VARCHAR(255) NOT NULL UNIQUE,
    description   TEXT,
    category      VARCHAR(50)  NOT NULL
                     CHECK (category IN ('JAVA', 'JAVASCRIPT', 'DSA')),
    level         VARCHAR(20)  CHECK (level IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')),
    price         NUMERIC(10,2) NOT NULL DEFAULT 0,
    published     BOOLEAN      NOT NULL DEFAULT FALSE,
    instructor_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_courses_category   ON courses (category);
CREATE INDEX IF NOT EXISTS ix_courses_published  ON courses (published);
CREATE INDEX IF NOT EXISTS ix_courses_instructor ON courses (instructor_id);

-- ---------------------------------------------------------------------------
-- 3. LESSONS  (ordered children of a course)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lessons (
    id               BIGSERIAL PRIMARY KEY,
    course_id        BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title            VARCHAR(255) NOT NULL,
    content          TEXT,
    video_url        VARCHAR(512),
    position         INT    NOT NULL DEFAULT 1,
    duration_minutes INT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_lesson_position UNIQUE (course_id, position)
);
CREATE INDEX IF NOT EXISTS ix_lessons_course ON lessons (course_id);

-- ---------------------------------------------------------------------------
-- 4. ENROLLMENTS  (student -> course)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS enrollments (
    id            BIGSERIAL PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id     BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    status        VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (status IN ('ACTIVE', 'COMPLETED', 'DROPPED')),
    enrolled_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at  TIMESTAMPTZ,
    CONSTRAINT uq_enrollment UNIQUE (user_id, course_id)
);
CREATE INDEX IF NOT EXISTS ix_enrollments_user     ON enrollments (user_id);
CREATE INDEX IF NOT EXISTS ix_enrollments_course   ON enrollments (course_id);
CREATE INDEX IF NOT EXISTS ix_enrollments_status   ON enrollments (status);
CREATE INDEX IF NOT EXISTS ix_enrollments_user_status ON enrollments (user_id, status);

-- ---------------------------------------------------------------------------
-- 5. LESSON_PROGRESS  (per enrollment, per lesson)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lesson_progress (
    id                BIGSERIAL PRIMARY KEY,
    enrollment_id     BIGINT NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
    lesson_id         BIGINT NOT NULL REFERENCES lessons(id)     ON DELETE CASCADE,
    status            VARCHAR(20) NOT NULL DEFAULT 'NOT_STARTED'
                          CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
    progress_percent  INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    last_accessed_at  TIMESTAMPTZ,
    completed_at      TIMESTAMPTZ,
    CONSTRAINT uq_lesson_progress UNIQUE (enrollment_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS ix_lp_enrollment ON lesson_progress (enrollment_id);
CREATE INDEX IF NOT EXISTS ix_lp_lesson    ON lesson_progress (lesson_id);

-- ---------------------------------------------------------------------------
-- 6. QUIZZES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quizzes (
    id                 BIGSERIAL PRIMARY KEY,
    course_id          BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title              VARCHAR(255) NOT NULL,
    description        TEXT,
    passing_score      INT NOT NULL DEFAULT 60 CHECK (passing_score BETWEEN 0 AND 100),
    time_limit_minutes INT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_quizzes_course ON quizzes (course_id);

-- ---------------------------------------------------------------------------
-- 7. QUESTIONS  (children of a quiz)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS questions (
    id            BIGSERIAL PRIMARY KEY,
    quiz_id       BIGINT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    prompt        TEXT  NOT NULL,
    option_a      TEXT  NOT NULL,
    option_b      TEXT  NOT NULL,
    option_c      TEXT  NOT NULL,
    option_d      TEXT  NOT NULL,
    correct_option VARCHAR(1) NOT NULL CHECK (correct_option IN ('A','B','C','D')),
    points        INT NOT NULL DEFAULT 1,
    position      INT NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ix_questions_quiz ON questions (quiz_id);

-- ---------------------------------------------------------------------------
-- 8. QUIZ_ATTEMPTS  (a student's attempt at a quiz)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quiz_attempts (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id)       ON DELETE CASCADE,
    quiz_id         BIGINT NOT NULL REFERENCES quizzes(id)     ON DELETE CASCADE,
    enrollment_id   BIGINT REFERENCES enrollments(id)         ON DELETE CASCADE,
    score           INT NOT NULL DEFAULT 0,
    total_points    INT NOT NULL DEFAULT 0,
    percentage      NUMERIC(5,2) NOT NULL DEFAULT 0,
    passed          BOOLEAN NOT NULL DEFAULT FALSE,
    status          VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS'
                        CHECK (status IN ('IN_PROGRESS','SUBMITTED','GRADED')),
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_attempts_user  ON quiz_attempts (user_id);
CREATE INDEX IF NOT EXISTS ix_attempts_quiz  ON quiz_attempts (quiz_id);
CREATE INDEX IF NOT EXISTS ix_attempts_enr   ON quiz_attempts (enrollment_id);

-- ---------------------------------------------------------------------------
-- Optional analytics view (used by admin dashboard)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_course_enrollment_stats AS
SELECT c.id            AS course_id,
       c.title         AS course_title,
       c.category,
       COUNT(DISTINCT e.user_id) AS total_students,
       COUNT(e.id)     AS total_enrollments
FROM courses c
LEFT JOIN enrollments e ON e.course_id = c.id
GROUP BY c.id, c.title, c.category;

-- ============================================================================
-- MySQL 8 NOTES (apply these substitutions, then run unchanged):
--   * TIMESTAMPTZ                     -> DATETIME
--   * now()                           -> CURRENT_TIMESTAMP
--   * BIGSERIAL PRIMARY KEY           -> BIGINT AUTO_INCREMENT PRIMARY KEY
--   * BOOLEAN                         -> TINYINT(1)
--   * NUMERIC(10,2)/NUMERIC(5,2)      -> DECIMAL(10,2)/DECIMAL(5,2)
--   * CREATE OR REPLACE VIEW          -> CREATE OR REPLACE VIEW (supported) or DROP+CREATE
--   * Append "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;" to each CREATE TABLE
-- Spring Boot's ddl-auto=validate + this DDL works on both engines.
-- ============================================================================

-- ============================================================================
-- SSC Mock Test Centre (fresh-install DDL; the live Supabase deployment uses
-- migration create_ssc_mock_test_centre with identical tables/grants)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ssc_exams (
    id              BIGSERIAL PRIMARY KEY,
    code            VARCHAR(40) NOT NULL UNIQUE,
    name            VARCHAR(255) NOT NULL,
    conducting_body VARCHAR(40) NOT NULL DEFAULT 'SSC',
    pattern_note    TEXT,
    config          JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ssc_questions (
    id                  BIGSERIAL PRIMARY KEY,
    exam_codes          TEXT NOT NULL DEFAULT '',
    subject             VARCHAR(40) NOT NULL,
    chapter             VARCHAR(120) NOT NULL DEFAULT '',
    topic               VARCHAR(120) NOT NULL DEFAULT '',
    difficulty          VARCHAR(20) NOT NULL DEFAULT 'MEDIUM'
                            CHECK (difficulty IN ('EASY','MEDIUM','HARD')),
    prompt_en           TEXT NOT NULL,
    prompt_hi           TEXT,
    options             JSONB NOT NULL,
    options_hi          JSONB,
    answer              CHAR(1) NOT NULL CHECK (answer IN ('A','B','C','D')),
    explanation_en      TEXT,
    explanation_hi      TEXT,
    source_type         VARCHAR(30) NOT NULL DEFAULT 'ORIGINAL'
                            CHECK (source_type IN ('OFFICIAL_PYQ','DOCUMENTED_PYQ','MEMORY_BASED','OPEN_SOURCE','ORIGINAL')),
    source_ref          TEXT,
    source_url          TEXT,
    licence             TEXT,
    verification_status VARCHAR(20) NOT NULL DEFAULT 'AUTHORED'
                            CHECK (verification_status IN ('VERIFIED','AUTHORED','UNVERIFIED','DISPUTED')),
    exam_year           INTEGER,
    shift               VARCHAR(60),
    content_hash        VARCHAR(64) UNIQUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ssc_questions_subject_chapter ON ssc_questions(subject, chapter);
CREATE INDEX IF NOT EXISTS idx_ssc_questions_exam_codes ON ssc_questions(exam_codes);
CREATE INDEX IF NOT EXISTS idx_ssc_questions_verification ON ssc_questions(verification_status);

CREATE TABLE IF NOT EXISTS ssc_attempts (
    id               BIGSERIAL PRIMARY KEY,
    user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_code        VARCHAR(40),
    test_kind        VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    mode             VARCHAR(20) NOT NULL DEFAULT 'EXAM' CHECK (mode IN ('EXAM','PRACTICE')),
    title            TEXT,
    status           VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS'
                         CHECK (status IN ('IN_PROGRESS','SUBMITTED','EXPIRED')),
    question_ids     JSONB NOT NULL DEFAULT '[]'::jsonb,
    responses        JSONB NOT NULL DEFAULT '{}'::jsonb,
    marked           JSONB NOT NULL DEFAULT '[]'::jsonb,
    visited          JSONB NOT NULL DEFAULT '[]'::jsonb,
    time_spent       JSONB NOT NULL DEFAULT '{}'::jsonb,
    subject_filter   VARCHAR(40),
    chapter_filter   VARCHAR(120),
    duration_seconds INTEGER NOT NULL DEFAULT 3600,
    total_questions  INTEGER NOT NULL DEFAULT 0,
    score            NUMERIC,
    max_score        NUMERIC,
    correct_count    INTEGER,
    incorrect_count  INTEGER,
    skipped_count    INTEGER,
    accuracy         NUMERIC,
    negative_marks   NUMERIC,
    summary          JSONB,
    started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at     TIMESTAMPTZ,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ssc_attempts_user_started ON ssc_attempts(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS ssc_bookmarks (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id BIGINT NOT NULL REFERENCES ssc_questions(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, question_id)
);
