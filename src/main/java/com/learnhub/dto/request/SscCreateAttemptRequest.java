package com.learnhub.dto.request;

import java.math.BigDecimal;

/**
 * Body for POST /api/ssc/attempts. testKind is one of
 * MOCK | SUBJECT | CHAPTER | TOPIC | DIFFICULTY | INCORRECT | BOOKMARK | CUSTOM.
 * Any numeric field left null falls back to the exam paper pattern
 * (or a sensible default) on the server.
 */
public record SscCreateAttemptRequest(
        String examCode,
        String testKind,
        String mode,
        Integer paperIndex,
        String subject,
        String chapter,
        String topic,
        String difficulty,
        Integer count,
        Integer durationMinutes,
        BigDecimal marksPerQuestion,
        BigDecimal negative,
        String title
) {
}
