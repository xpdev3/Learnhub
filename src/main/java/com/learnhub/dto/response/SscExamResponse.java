package com.learnhub.dto.response;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;

public record SscExamResponse(
        Long id,
        String code,
        String name,
        String conductingBody,
        String patternNote,
        JsonNode config,
        Instant createdAt
) {
}
