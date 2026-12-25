package com.learnhub.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record QuizSubmitRequest(
        @NotNull(message = "Attempt id is required") Long attemptId,
        @Valid List<AnswerItem> answers
) {
    public record AnswerItem(
            @NotNull(message = "Question id is required") Long questionId,
            String selectedOption
    ) {}
}
