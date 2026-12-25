package com.learnhub.dto.response;

import com.learnhub.entity.EnrollmentStatus;

import java.time.Instant;

public record EnrollmentResponse(
        Long id,
        Long userId,
        Long courseId,
        String courseTitle,
        String courseCategory,
        EnrollmentStatus status,
        Instant enrolledAt,
        Instant completedAt,
        int completedLessons,
        int totalLessons,
        int progressPercent
) {}
