package com.learnhub.service;

import com.learnhub.entity.Question;
import com.learnhub.entity.AttemptStatus;
import com.learnhub.dto.response.QuizAttemptResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Pure, side-effect-free quiz grading logic.
 * Kept framework-free on purpose so it can be unit-tested with plain JUnit.
 */
public class QuizGrader {

    /**
     * @param questions       the questions of the quiz (with points + correct option)
     * @param selectedByQuestion student's selected option keyed by question id (may be null/blank)
     * @param passingScore    quiz passing threshold (0-100)
     */
    public GradingResult grade(List<Question> questions,
                               Map<Long, String> selectedByQuestion,
                               int passingScore) {
        int score = 0;
        int totalPoints = 0;
        List<QuizAttemptResponse.AnswerResult> results = new ArrayList<>();

        for (Question q : questions) {
            totalPoints += q.getPoints();
            String selected = selectedByQuestion.get(q.getId());
            boolean correct = selected != null && selected.equalsIgnoreCase(q.getCorrectOption());
            int awarded = correct ? q.getPoints() : 0;
            score += awarded;
            results.add(new QuizAttemptResponse.AnswerResult(
                    q.getId(), selected, q.getCorrectOption(), correct, awarded));
        }

        BigDecimal percentage = totalPoints == 0
                ? BigDecimal.ZERO
                : BigDecimal.valueOf(score * 100.0 / totalPoints)
                    .setScale(2, RoundingMode.HALF_UP);

        boolean passed = percentage.compareTo(BigDecimal.valueOf(passingScore)) >= 0;

        return new GradingResult(score, totalPoints, percentage, passed, results);
    }

    public record GradingResult(
            int score,
            int totalPoints,
            BigDecimal percentage,
            boolean passed,
            List<QuizAttemptResponse.AnswerResult> results
    ) {}
}
