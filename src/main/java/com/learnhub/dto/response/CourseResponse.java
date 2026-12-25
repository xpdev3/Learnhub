package com.learnhub.dto.response;

import com.learnhub.entity.CourseCategory;
import com.learnhub.entity.CourseLevel;

import java.math.BigDecimal;
import java.time.Instant;

public record CourseResponse(
        Long id,
        String title,
        String slug,
        String description,
        CourseCategory category,
        CourseLevel level,
        BigDecimal price,
        boolean published,
        Long instructorId,
        int lessonCount,
        Instant createdAt
) {}
