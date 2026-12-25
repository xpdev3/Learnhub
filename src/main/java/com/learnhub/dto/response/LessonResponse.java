package com.learnhub.dto.response;

import java.time.Instant;

public record LessonResponse(
        Long id,
        Long courseId,
        String title,
        String content,
        String videoUrl,
        int position,
        Integer durationMinutes,
        Instant createdAt
) {}
