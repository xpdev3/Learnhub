package com.learnhub.dto.response;

import java.time.Instant;

public record SscBookmarkItemResponse(
        Long questionId,
        Instant createdAt,
        SscQuestionResponse question
) {
}
