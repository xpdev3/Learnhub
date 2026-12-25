package com.learnhub.dto.response;

import java.util.Map;

public record SscAdminStatsResponse(
        long totalQuestions,
        Map<String, Long> bySubject,
        Map<String, Long> byVerification,
        long totalAttempts,
        long submittedAttempts
) {
}
