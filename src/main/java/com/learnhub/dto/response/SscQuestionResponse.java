package com.learnhub.dto.response;

import java.util.List;

/**
 * Question DTO. When {@code reveal} is false (examination mode), answer and
 * explanation fields are null so no hints leak to the client.
 */
public record SscQuestionResponse(
        Long id,
        String examCodes,
        String subject,
        String chapter,
        String topic,
        String difficulty,
        String promptEn,
        String promptHi,
        List<String> options,
        List<String> optionsHi,
        String answer,
        String explanationEn,
        String explanationHi,
        String sourceType,
        String sourceRef,
        String sourceUrl,
        String licence,
        String verificationStatus,
        Integer examYear,
        String shift
) {
}
