package com.learnhub.dto.request;

import java.util.List;
import java.util.Map;

/** Final payload on submit; grading happens server-side from the answer key. */
public record SscSubmitRequest(
        Map<String, String> responses,
        List<Long> marked,
        List<Long> visited,
        Map<String, Long> timeSpent
) {
}
