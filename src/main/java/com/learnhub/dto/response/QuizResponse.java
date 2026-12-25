package com.learnhub.dto.response;

import java.util.List;

public record QuizResponse(
        Long id,
        Long courseId,
        String title,
        String description,
        int passingScore,
        Integer timeLimitMinutes,
        List<QuestionResponse> questions
) {}
