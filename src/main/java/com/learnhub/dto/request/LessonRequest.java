package com.learnhub.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record LessonRequest(
        @NotBlank(message = "Title is required") String title,
        String content,
        String videoUrl,
        @Min(1) int position,
        Integer durationMinutes
) {}
