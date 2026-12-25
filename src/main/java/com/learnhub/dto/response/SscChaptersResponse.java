package com.learnhub.dto.response;

import java.util.List;

/** Subject -> chapter -> topic hierarchy with counts, for the test builder. */
public record SscChaptersResponse(
        List<SubjectEntry> subjects
) {
    public record SubjectEntry(String subject, long total, List<ChapterEntry> chapters) {
    }

    public record ChapterEntry(String chapter, long count, List<TopicEntry> topics) {
    }

    public record TopicEntry(String topic, long count) {
    }
}
