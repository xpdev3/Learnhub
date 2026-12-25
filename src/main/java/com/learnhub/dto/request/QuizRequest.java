package com.learnhub.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record QuizRequest(
        @NotBlank(message = "Title is required") String title,
        String description,
        @Min(1) int passingScore,
        Integer timeLimitMinutes
) {}
