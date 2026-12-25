package com.learnhub.service;

import com.learnhub.dto.request.QuizSubmitRequest;
import com.learnhub.dto.response.QuizAttemptResponse;
import com.learnhub.entity.AttemptStatus;
import com.learnhub.entity.Question;
import com.learnhub.entity.Quiz;
import com.learnhub.entity.QuizAttempt;
import com.learnhub.exception.BadRequestException;
import com.learnhub.repository.QuestionRepository;
import com.learnhub.repository.QuizAttemptRepository;
import com.learnhub.repository.QuizRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class QuizServiceTest {

    @Mock QuizRepository quizRepository;
    @Mock QuestionRepository questionRepository;
    @Mock QuizAttemptRepository attemptRepository;
    @InjectMocks QuizService service;

    private Question q(Long id, String correct, int points) {
        Question question = new Question();
        question.setId(id);
        question.setCorrectOption(correct);
        question.setPoints(points);
        return question;
    }

    @Test
    void submitGradesAttemptAndMarksPassed() {
        QuizAttempt attempt = new QuizAttempt(); attempt.setId(50L); attempt.setQuizId(5L); attempt.setUserId(1L);
        attempt.setStatus(AttemptStatus.IN_PROGRESS);
        Quiz quiz = new Quiz(); quiz.setId(5L); quiz.setPassingScore(60);
        Question question = q(9L, "A", 10);

        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        when(quizRepository.findById(5L)).thenReturn(Optional.of(quiz));
        when(questionRepository.findByQuizIdOrderByPositionAsc(5L)).thenReturn(List.of(question));
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(i -> i.getArgument(0));

        QuizSubmitRequest req = new QuizSubmitRequest(50L,
                List.of(new QuizSubmitRequest.AnswerItem(9L, "A")));

        QuizAttemptResponse r = service.submit(5L, req, 1L);

        assertTrue(r.passed());
        assertEquals(10, r.score());
        assertEquals(10, r.totalPoints());
        assertEquals(0, r.percentage().compareTo(new BigDecimal("100.00")));
        assertEquals(AttemptStatus.GRADED, r.status());
    }

    @Test
    void submitRejectsWrongUser() {
        QuizAttempt attempt = new QuizAttempt(); attempt.setId(50L); attempt.setQuizId(5L); attempt.setUserId(2L);
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        QuizSubmitRequest req = new QuizSubmitRequest(50L, List.of());
        assertThrows(BadRequestException.class, () -> service.submit(5L, req, 1L));
    }

    @Test
    void submitRejectsAlreadyGraded() {
        QuizAttempt attempt = new QuizAttempt(); attempt.setId(50L); attempt.setQuizId(5L); attempt.setUserId(1L);
        attempt.setStatus(AttemptStatus.GRADED);
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        QuizSubmitRequest req = new QuizSubmitRequest(50L, List.of());
        assertThrows(BadRequestException.class, () -> service.submit(5L, req, 1L));
    }
}
