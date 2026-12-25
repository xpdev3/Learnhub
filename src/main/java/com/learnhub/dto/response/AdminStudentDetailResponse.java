package com.learnhub.dto.response;

import com.learnhub.entity.AttemptStatus;
import com.learnhub.entity.EnrollmentStatus;
import com.learnhub.entity.ProgressStatus;
import com.learnhub.entity.Role;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Full admin view of one student: every enrolment with per-lesson
 * reading status (what they read, how far they got, when) and every
 * quiz attempt with its score. Lessons with no progress row are
 * reported as NOT_STARTED so "not read yet" is explicit.
 */
public record AdminStudentDetailResponse(
        Long userId,
        String email,
        String fullName,
        Role role,
        Instant createdAt,
        List<EnrollmentDetail> enrollments,
        List<QuizAttemptSummary> quizAttempts
) {
    public record EnrollmentDetail(
            Long enrollmentId,
            Long courseId,
            String courseTitle,
            String courseCategory,
            EnrollmentStatus status,
            int progressPercent,
            int completedLessons,
            int totalLessons,
            Instant enrolledAt,
            Instant completedAt,
            List<LessonProgressDetail> lessons
    ) {}

    public record LessonProgressDetail(
            Long lessonId,
            String lessonTitle,
            int position,
            ProgressStatus status,
            int progressPercent,
            Instant lastAccessedAt,
            Instant completedAt
    ) {}

    public record QuizAttemptSummary(
            Long attemptId,
            Long quizId,
            String quizTitle,
            Long courseId,
            String courseTitle,
            int score,
            int totalPoints,
            BigDecimal percentage,
            boolean passed,
            AttemptStatus status,
            Instant startedAt,
            Instant submittedAt
    ) {}
}
