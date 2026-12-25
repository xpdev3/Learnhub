package com.learnhub.dto.response;

import com.learnhub.entity.AttemptStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record QuizAttemptResponse(
        Long id,
        Long userId,
        Long quizId,
        int score,
        int totalPoints,
        BigDecimal percentage,
        boolean passed,
        AttemptStatus status,
        Instant startedAt,
        Instant submittedAt,
        List<AnswerResult> results
) {
    public record AnswerResult(
            Long questionId,
            String selectedOption,
            String correctOption,
            boolean correct,
            int pointsAwarded
    ) {}
}
