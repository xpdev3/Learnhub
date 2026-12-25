package com.learnhub.dto.response;

import com.fasterxml.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public record SscAttemptResponse(
        Long id,
        String examCode,
        String testKind,
        String mode,
        String title,
        String status,
        List<Long> questionIds,
        Map<String, String> responses,
        List<Long> marked,
        List<Long> visited,
        Map<String, Long> timeSpent,
        String subjectFilter,
        String chapterFilter,
        Integer durationSeconds,
        Integer totalQuestions,
        BigDecimal score,
        BigDecimal maxScore,
        Integer correctCount,
        Integer incorrectCount,
        Integer skippedCount,
        BigDecimal accuracy,
        BigDecimal negativeMarks,
        Long timeUsedSeconds,
        JsonNode summary,
        Instant startedAt,
        Instant submittedAt,
        Instant updatedAt
) {
}
