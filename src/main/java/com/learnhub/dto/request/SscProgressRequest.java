package com.learnhub.dto.request;

import java.util.List;
import java.util.Map;

/** Autosave payload for an in-progress SSC attempt. */
public record SscProgressRequest(
        Map<String, String> responses,
        List<Long> marked,
        List<Long> visited,
        Map<String, Long> timeSpent
) {
}
