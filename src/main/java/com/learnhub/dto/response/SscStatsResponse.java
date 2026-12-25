package com.learnhub.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record SscStatsResponse(
        long totalAttempts,
        long submittedAttempts,
        long inProgressAttempts,
        BigDecimal averageAccuracy,
        long totalCorrect,
        long totalIncorrect,
        long totalSkipped,
        long bookmarkCount,
        List<InProgressItem> inProgress,
        List<SscAttemptResponse> recent,
        List<WeakChapter> weakChapters
) {
    public record InProgressItem(Long id, String title, String examCode, String testKind, String mode,
                                 Integer totalQuestions, Instant startedAt) {
    }

    public record WeakChapter(String subject, String chapter, long attempted, long correct, BigDecimal accuracy) {
    }
}
