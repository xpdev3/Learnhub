package com.learnhub.dto.request;

import com.learnhub.entity.ProgressStatus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record LessonProgressRequest(
        @NotNull(message = "Status is required") ProgressStatus status,
        @Min(0) @Max(100) int progressPercent
) {}
