package com.learnhub.dto.request;

import com.fasterxml.jackson.databind.JsonNode;

/** Admin pattern update for one exam. Null fields are left unchanged. */
public record SscExamUpdateRequest(
        String name,
        String patternNote,
        JsonNode config
) {
}
