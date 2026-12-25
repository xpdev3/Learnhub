package com.learnhub.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record QuestionRequest(
        @NotBlank(message = "Prompt is required") String prompt,
        @NotBlank(message = "Option A is required") String optionA,
        @NotBlank(message = "Option B is required") String optionB,
        @NotBlank(message = "Option C is required") String optionC,
        @NotBlank(message = "Option D is required") String optionD,
        @NotNull @Pattern(regexp = "[A-D]", message = "correctOption must be A, B, C or D") String correctOption,
        @Min(1) int points,
        int position
) {}
