package com.learnhub.dto.response;

import com.learnhub.entity.EnrollmentStatus;
import com.learnhub.entity.Role;

import java.time.Instant;
import java.util.List;

/**
 * Admin view of one student: identity plus overall learning progress
 * across every course they are enrolled in (how much they have read).
 */
public record AdminStudentResponse(
        Long userId,
        String email,
        String fullName,
        Role role,
        Instant createdAt,
        int enrollmentCount,
        int overallProgressPercent,
        Instant lastActiveAt,
        List<EnrollmentSummary> enrollments
) {
    public record EnrollmentSummary(
            Long enrollmentId,
            Long courseId,
            String courseTitle,
            String courseCategory,
            EnrollmentStatus status,
            int progressPercent,
            int completedLessons,
            int totalLessons,
            Instant enrolledAt,
            Instant completedAt
    ) {}
}
