-- ============================================================================
-- LearnHub — Sample Data
-- ============================================================================
-- Sample student accounts share the password:  password
-- (BCrypt hash below is the Spring Security reference hash for "password".)
-- The administrator account (xpdev3039@gmail.com) is seeded with a DISABLED
-- placeholder hash -- no usable credential is stored in this repo. Set a real
-- BCrypt hash for it in the target database before first admin login, e.g.
-- PostgreSQL: UPDATE users SET password_hash = crypt('<strong-admin-password>', gen_salt('bf', 10))
--             WHERE email = 'xpdev3039@gmail.com';   -- requires pgcrypto
-- Rows reference each other by BUSINESS KEY (email / slug) via subqueries so
-- the data loads cleanly no matter what surrogate IDs the sequences assign.
-- ============================================================================

-- ---------------------------------------------------------------- USERS ----
-- BCrypt("$2a$10$dXJ3SW6G7P50lGmMkkmwe.20cQQubK3.HZWzG3YB1tl.BSXKYEX/O") == "password" (students)
INSERT INTO users (email, password_hash, full_name, role, created_at, updated_at) VALUES
('xpdev3039@gmail.com', 'DISABLED_SET_ADMIN_PASSWORD_HASH', 'Xp Dev', 'ROLE_ADMIN', '2025-01-01 08:00:00+00', '2025-01-01 08:00:00+00'),
('aarav@learnhub.com',  '$2a$10$dXJ3SW6G7P50lGmMkkmwe.20cQQubK3.HZWzG3YB1tl.BSXKYEX/O', 'Aarav Sharma',         'ROLE_STUDENT','2025-01-05 09:30:00+00', '2025-01-05 09:30:00+00'),
('diya@learnhub.com',   '$2a$10$dXJ3SW6G7P50lGmMkkmwe.20cQQubK3.HZWzG3YB1tl.BSXKYEX/O', 'Diya Patel',           'ROLE_STUDENT','2025-01-06 11:15:00+00', '2025-01-06 11:15:00+00'),
('rohan@learnhub.com',  '$2a$10$dXJ3SW6G7P50lGmMkkmwe.20cQQubK3.HZWzG3YB1tl.BSXKYEX/O', 'Rohan Verma',          'ROLE_STUDENT','2025-01-07 14:45:00+00', '2025-01-07 14:45:00+00');

-- --------------------------------------------------------------- COURSES ----
INSERT INTO courses (title, slug, description, category, level, price, published, instructor_id, created_at, updated_at) VALUES
('Java Fundamentals', 'java-fundamentals',
 'Core Java: syntax, OOP, collections and exception handling for absolute beginners.',
 'JAVA', 'BEGINNER', 4999.00, TRUE,
 (SELECT id FROM users WHERE email='xpdev3039@gmail.com'), '2025-01-10 10:00:00+00', '2025-01-10 10:00:00+00'),

('Advanced Java & Spring Boot', 'advanced-java-spring-boot',
 'Build production REST APIs with Spring Boot, JPA, Security and JWT.',
 'JAVA', 'ADVANCED', 8999.00, TRUE,
 (SELECT id FROM users WHERE email='xpdev3039@gmail.com'), '2025-01-12 10:00:00+00', '2025-01-12 10:00:00+00'),

('JavaScript Deep Dive', 'javascript-deep-dive',
 'Closures, prototypes, async/await, modules and the modern DOM.',
 'JAVASCRIPT', 'INTERMEDIATE', 5999.00, TRUE,
 (SELECT id FROM users WHERE email='xpdev3039@gmail.com'), '2025-01-14 10:00:00+00', '2025-01-14 10:00:00+00'),

('Data Structures & Algorithms in Java', 'dsa-java',
 'Arrays, linked lists, trees, graphs, sorting and interview patterns.',
 'DSA', 'INTERMEDIATE', 7499.00, TRUE,
 (SELECT id FROM users WHERE email='xpdev3039@gmail.com'), '2025-01-16 10:00:00+00', '2025-01-16 10:00:00+00');

-- ---------------------------------------------------------------- LESSONS ----
INSERT INTO lessons (course_id, title, content, video_url, position, duration_minutes, created_at, updated_at) VALUES
((SELECT id FROM courses WHERE slug='java-fundamentals'), 'Setting Up Your Environment', 'Install JDK 21 and IntelliJ IDEA.', 'https://video.learnhub.io/java-01', 1, 25, '2025-01-10 11:00:00+00', '2025-01-10 11:00:00+00'),
((SELECT id FROM courses WHERE slug='java-fundamentals'), 'Variables, Types & Operators',    'Primitives, wrappers and the type system.', 'https://video.learnhub.io/java-02', 2, 35, '2025-01-10 11:30:00+00', '2025-01-10 11:30:00+00'),
((SELECT id FROM courses WHERE slug='java-fundamentals'), 'Object-Oriented Programming',     'Classes, inheritance, polymorphism.',     'https://video.learnhub.io/java-03', 3, 45, '2025-01-10 12:00:00+00', '2025-01-10 12:00:00+00'),

((SELECT id FROM courses WHERE slug='advanced-java-spring-boot'), 'Spring Boot Project Structure', 'Starters, autoconfig and the context.', 'https://video.learnhub.io/sb-01', 1, 30, '2025-01-12 11:00:00+00', '2025-01-12 11:00:00+00'),
((SELECT id FROM courses WHERE slug='advanced-java-spring-boot'), 'Building REST Controllers',      '@RequestMapping, DTOs and validation.',  'https://video.learnhub.io/sb-02', 2, 40, '2025-01-12 11:40:00+00', '2025-01-12 11:40:00+00'),
((SELECT id FROM courses WHERE slug='advanced-java-spring-boot'), 'Securing APIs with JWT',         'Stateless auth and RBAC.',               'https://video.learnhub.io/sb-03', 3, 50, '2025-01-12 12:20:00+00', '2025-01-12 12:20:00+00'),

((SELECT id FROM courses WHERE slug='javascript-deep-dive'), 'The Execution Context', 'Hoisting, scope and the call stack.', 'https://video.learnhub.io/js-01', 1, 30, '2025-01-14 11:00:00+00', '2025-01-14 11:00:00+00'),
((SELECT id FROM courses WHERE slug='javascript-deep-dive'), 'Closures & Prototypes',  'Lexical scope and the prototype chain.', 'https://video.learnhub.io/js-02', 2, 40, '2025-01-14 11:40:00+00', '2025-01-14 11:40:00+00'),

((SELECT id FROM courses WHERE slug='dsa-java'), 'Complexity Analysis', 'Big-O notation and trade-offs.', 'https://video.learnhub.io/dsa-01', 1, 35, '2025-01-16 11:00:00+00', '2025-01-16 11:00:00+00'),
((SELECT id FROM courses WHERE slug='dsa-java'), 'Linked Lists',        'Singly vs doubly linked lists.', 'https://video.learnhub.io/dsa-02', 2, 45, '2025-01-16 11:45:00+00', '2025-01-16 11:45:00+00'),
((SELECT id FROM courses WHERE slug='dsa-java'), 'Trees & Graphs',      'BST, heaps, BFS/DFS.',           'https://video.learnhub.io/dsa-03', 3, 55, '2025-01-16 12:30:00+00', '2025-01-16 12:30:00+00');

-- ------------------------------------------------------------- ENROLLMENTS ---
INSERT INTO enrollments (user_id, course_id, status, enrolled_at, completed_at) VALUES
((SELECT id FROM users WHERE email='aarav@learnhub.com'), (SELECT id FROM courses WHERE slug='java-fundamentals'),          'ACTIVE',     '2025-02-01 10:00:00+00', NULL),
((SELECT id FROM users WHERE email='aarav@learnhub.com'), (SELECT id FROM courses WHERE slug='advanced-java-spring-boot'),  'ACTIVE', '2025-02-05 10:00:00+00', NULL),
((SELECT id FROM users WHERE email='diya@learnhub.com'),  (SELECT id FROM courses WHERE slug='javascript-deep-dive'),        'ACTIVE',     '2025-02-02 12:00:00+00', NULL),
((SELECT id FROM users WHERE email='diya@learnhub.com'),  (SELECT id FROM courses WHERE slug='dsa-java'),                    'COMPLETED',  '2025-02-03 12:00:00+00', '2025-04-10 12:00:00+00'),
((SELECT id FROM users WHERE email='rohan@learnhub.com'), (SELECT id FROM courses WHERE slug='java-fundamentals'),           'ACTIVE',     '2025-02-04 09:00:00+00', NULL),
((SELECT id FROM users WHERE email='rohan@learnhub.com'), (SELECT id FROM courses WHERE slug='dsa-java'),                    'ACTIVE',     '2025-02-06 09:00:00+00', NULL);

-- ---------------------------------------------------------- LESSON PROGRESS --
-- Aarav completed lesson 1 of Java Fundamentals, in progress on lesson 2
INSERT INTO lesson_progress (enrollment_id, lesson_id, status, progress_percent, last_accessed_at, completed_at) VALUES
((SELECT id FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='aarav@learnhub.com') AND course_id=(SELECT id FROM courses WHERE slug='java-fundamentals')),
 (SELECT id FROM lessons WHERE course_id=(SELECT id FROM courses WHERE slug='java-fundamentals') AND position=1),
 'COMPLETED', 100, '2025-02-01 11:00:00+00', '2025-02-01 11:00:00+00'),
((SELECT id FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='aarav@learnhub.com') AND course_id=(SELECT id FROM courses WHERE slug='java-fundamentals')),
 (SELECT id FROM lessons WHERE course_id=(SELECT id FROM courses WHERE slug='java-fundamentals') AND position=2),
 'IN_PROGRESS', 50, '2025-02-02 11:00:00+00', NULL);

-- ---------------------------------------------------------------- QUIZZES ---
INSERT INTO quizzes (course_id, title, description, passing_score, time_limit_minutes, created_at) VALUES
((SELECT id FROM courses WHERE slug='java-fundamentals'), 'Java Basics Quiz', 'Test your core Java knowledge.', 60, 20, '2025-01-20 10:00:00+00'),
((SELECT id FROM courses WHERE slug='dsa-java'),          'DSA Foundations Quiz', 'Big-O and data structures.',   70, 30, '2025-01-22 10:00:00+00');

-- --------------------------------------------------------------- QUESTIONS --
INSERT INTO questions (quiz_id, prompt, option_a, option_b, option_c, option_d, correct_option, points, position) VALUES
((SELECT id FROM quizzes WHERE title='Java Basics Quiz'),
 'Which keyword creates an instance of a class?', 'new', 'create', 'instanceof', 'malloc', 'A', 1, 1),
((SELECT id FROM quizzes WHERE title='Java Basics Quiz'),
 'What is the default value of a boolean field?', 'true', 'false', 'null', '0', 'B', 1, 2),
((SELECT id FROM quizzes WHERE title='Java Basics Quiz'),
 'Which collection preserves insertion order?', 'HashSet', 'HashMap', 'LinkedHashSet', 'TreeSet', 'C', 1, 3),

((SELECT id FROM quizzes WHERE title='DSA Foundations Quiz'),
 'What is the time complexity of binary search?', 'O(n)', 'O(log n)', 'O(n log n)', 'O(1)', 'B', 2, 1),
((SELECT id FROM quizzes WHERE title='DSA Foundations Quiz'),
 'Which structure is LIFO?', 'Queue', 'Stack', 'Array', 'Heap', 'B', 2, 2),
((SELECT id FROM quizzes WHERE title='DSA Foundations Quiz'),
 'Average lookup in a hash table?', 'O(n)', 'O(log n)', 'O(1)', 'O(n^2)', 'C', 2, 3);

-- ----------------------------------------------------------- QUIZ ATTEMPTS -
-- Diya graded attempt on DSA quiz (3/3 correct, 100%, passed)
INSERT INTO quiz_attempts (user_id, quiz_id, enrollment_id, score, total_points, percentage, passed, status, started_at, submitted_at) VALUES
((SELECT id FROM users WHERE email='diya@learnhub.com'),
 (SELECT id FROM quizzes WHERE title='DSA Foundations Quiz'),
 (SELECT id FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='diya@learnhub.com') AND course_id=(SELECT id FROM courses WHERE slug='dsa-java')),
 6, 6, 100.00, TRUE, 'GRADED', '2025-04-10 11:00:00+00', '2025-04-10 11:25:00+00'),
-- Aarav in-progress attempt on Java quiz (3 points possible, not yet submitted)
((SELECT id FROM users WHERE email='aarav@learnhub.com'),
 (SELECT id FROM quizzes WHERE title='Java Basics Quiz'),
 (SELECT id FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='aarav@learnhub.com') AND course_id=(SELECT id FROM courses WHERE slug='java-fundamentals')),
 0, 3, 0.00, FALSE, 'IN_PROGRESS', '2025-02-10 11:00:00+00', NULL);
