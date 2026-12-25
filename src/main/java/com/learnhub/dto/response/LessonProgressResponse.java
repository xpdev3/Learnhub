package com.learnhub.dto.response;

import com.learnhub.entity.ProgressStatus;

import java.time.Instant;

public record LessonProgressResponse(
        Long id,
        Long enrollmentId,
        Long lessonId,
        String lessonTitle,
        ProgressStatus status,
        int progressPercent,
        Instant lastAccessedAt,
        Instant completedAt
) {}
