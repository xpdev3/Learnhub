package com.learnhub.service;

import com.learnhub.entity.Question;
import com.learnhub.dto.response.QuizAttemptResponse;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class QuizGraderTest {

    private final QuizGrader grader = new QuizGrader();

    private Question q(Long id, String correct, int points) {
        Question question = new Question();
        question.setId(id);
        question.setCorrectOption(correct);
        question.setPoints(points);
        return question;
    }

    @Test
    void gradesCorrectlyAndComputesPercentage() {
        List<Question> questions = List.of(q(1L, "A", 2), q(2L, "B", 2));
        Map<Long, String> answers = Map.of(1L, "A", 2L, "C");
        // 1 of 2 correct -> 2/4 = 50.00%, passing score 60 -> not passed
        QuizGrader.GradingResult r = grader.grade(questions, answers, 60);

        assertEquals(2, r.score());
        assertEquals(4, r.totalPoints());
        assertEquals(0, r.percentage().compareTo(new BigDecimal("50.00")));
        assertFalse(r.passed());
        assertEquals(2, r.results().size());
        assertTrue(r.results().get(0).correct());
        assertFalse(r.results().get(1).correct());
        assertEquals(2, r.results().get(0).pointsAwarded());
        assertEquals(0, r.results().get(1).pointsAwarded());
    }

    @Test
    void allCorrectPassesAndCapsAt100() {
        List<Question> questions = List.of(q(1L, "A", 1), q(2L, "B", 1), q(3L, "C", 1));
        Map<Long, String> answers = Map.of(1L, "a", 2L, "B", 3L, "c"); // case-insensitive
        QuizGrader.GradingResult r = grader.grade(questions, answers, 70);

        assertEquals(3, r.score());
        assertEquals(3, r.totalPoints());
        assertEquals(0, r.percentage().compareTo(new BigDecimal("100.00")));
        assertTrue(r.passed());
    }

    @Test
    void emptyQuizYieldsZeroPercentage() {
        QuizGrader.GradingResult r = grader.grade(List.of(), Map.of(), 60);
        assertEquals(0, r.percentage().compareTo(BigDecimal.ZERO));
        assertFalse(r.passed());
    }

    @Test
    void missingAnswerCountsAsIncorrect() {
        List<Question> questions = List.of(q(1L, "A", 5));
        QuizGrader.GradingResult r = grader.grade(questions, Map.of(), 1);
        assertEquals(0, r.score());
        assertEquals(5, r.totalPoints());
        assertFalse(r.results().get(0).correct());
    }
}
