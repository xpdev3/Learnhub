package com.learnhub.dto.response;

/**
 * Public question representation. When {@code revealAnswer} is false the
 * correct option is omitted (e.g. for students taking the quiz).
 */
public record QuestionResponse(
        Long id,
        String prompt,
        String optionA,
        String optionB,
        String optionC,
        String optionD,
        String correctOption,
        int points,
        int position
) {
    public static QuestionResponse of(com.learnhub.entity.Question q, boolean revealAnswer) {
        return new QuestionResponse(
                q.getId(), q.getPrompt(), q.getOptionA(), q.getOptionB(),
                q.getOptionC(), q.getOptionD(),
                revealAnswer ? q.getCorrectOption() : null,
                q.getPoints(), q.getPosition());
    }
}
