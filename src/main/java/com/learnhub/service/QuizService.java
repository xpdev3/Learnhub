package com.learnhub.service;

import com.learnhub.dto.request.QuizSubmitRequest;
import com.learnhub.dto.response.QuizAttemptResponse;
import com.learnhub.dto.response.QuizResponse;
import com.learnhub.dto.response.QuestionResponse;
import com.learnhub.entity.AttemptStatus;
import com.learnhub.entity.Question;
import com.learnhub.entity.Quiz;
import com.learnhub.entity.QuizAttempt;
import com.learnhub.exception.BadRequestException;
import com.learnhub.exception.ResourceNotFoundException;
import com.learnhub.repository.QuestionRepository;
import com.learnhub.repository.QuizAttemptRepository;
import com.learnhub.repository.QuizRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class QuizService {

    private final QuizRepository quizRepository;
    private final QuestionRepository questionRepository;
    private final QuizAttemptRepository attemptRepository;
    private final QuizGrader grader = new QuizGrader();

    public QuizService(QuizRepository quizRepository,
                       QuestionRepository questionRepository,
                       QuizAttemptRepository attemptRepository) {
        this.quizRepository = quizRepository;
        this.questionRepository = questionRepository;
        this.attemptRepository = attemptRepository;
    }

    /** Public course preview — answers are NOT revealed. */
    public QuizResponse getQuizByCourse(Long courseId) {
        Quiz quiz = quizRepository.findByCourseId(courseId).stream().findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("No quiz for course: " + courseId));
        return toResponse(quiz, false);
    }

    /** Admin / owner view — answers revealed when {@code reveal} is true. */
    public QuizResponse getQuiz(Long quizId, boolean reveal) {
        Quiz quiz = quizRepository.findById(quizId)
                .orElseThrow(() -> new ResourceNotFoundException("Quiz not found: " + quizId));
        return toResponse(quiz, reveal);
    }

    @Transactional
    public QuizAttemptResponse startAttempt(Long quizId, Long userId, Long enrollmentId) {
        Quiz quiz = quizRepository.findById(quizId)
                .orElseThrow(() -> new ResourceNotFoundException("Quiz not found: " + quizId));
        QuizAttempt a = new QuizAttempt();
        a.setUserId(userId);
        a.setQuizId(quiz.getId());
        a.setEnrollmentId(enrollmentId);
        a.setScore(0);
        a.setTotalPoints(0);
        a.setPercentage(BigDecimal.ZERO);
        a.setPassed(false);
        a.setStatus(AttemptStatus.IN_PROGRESS);
        a.setStartedAt(Instant.now());
        return toResponse(attemptRepository.save(a), List.of());
    }

    @Transactional
    public QuizAttemptResponse submit(Long quizId, QuizSubmitRequest req, Long userId) {
        QuizAttempt attempt = attemptRepository.findById(req.attemptId())
                .orElseThrow(() -> new ResourceNotFoundException("Attempt not found: " + req.attemptId()));
        if (!attempt.getQuizId().equals(quizId)) {
            throw new BadRequestException("Attempt does not belong to this quiz");
        }
        if (!attempt.getUserId().equals(userId)) {
            throw new BadRequestException("You can only submit your own attempts");
        }
        if (attempt.getStatus() == AttemptStatus.GRADED) {
            throw new BadRequestException("Attempt already graded");
        }

        Quiz quiz = quizRepository.findById(quizId)
                .orElseThrow(() -> new ResourceNotFoundException("Quiz not found: " + quizId));
        List<Question> questions = questionRepository.findByQuizIdOrderByPositionAsc(quizId);
        Map<Long, String> selected = req.answers() == null ? Map.of() :
                req.answers().stream()
                        .collect(Collectors.toMap(QuizSubmitRequest.AnswerItem::questionId,
                                a -> a.selectedOption(), (a, b) -> b));

        QuizGrader.GradingResult result = grader.grade(questions, selected, quiz.getPassingScore());

        attempt.setScore(result.score());
        attempt.setTotalPoints(result.totalPoints());
        attempt.setPercentage(result.percentage());
        attempt.setPassed(result.passed());
        attempt.setStatus(AttemptStatus.GRADED);
        attempt.setSubmittedAt(Instant.now());
        QuizAttempt saved = attemptRepository.save(attempt);

        return new QuizAttemptResponse(saved.getId(), saved.getUserId(), saved.getQuizId(),
                saved.getScore(), saved.getTotalPoints(), saved.getPercentage(),
                saved.isPassed(), saved.getStatus(), saved.getStartedAt(),
                saved.getSubmittedAt(), result.results());
    }

    public List<QuizAttemptResponse> myAttempts(Long userId) {
        return attemptRepository.findByUserId(userId).stream()
                .map(a -> toResponse(a, List.of()))
                .toList();
    }

    // ---- mapping ---------------------------------------------------------

    private QuizResponse toResponse(Quiz quiz, boolean reveal) {
        List<QuestionResponse> questions = questionRepository.findByQuizIdOrderByPositionAsc(quiz.getId())
                .stream().map(q -> QuestionResponse.of(q, reveal)).toList();
        return new QuizResponse(quiz.getId(), quiz.getCourseId(), quiz.getTitle(),
                quiz.getDescription(), quiz.getPassingScore(), quiz.getTimeLimitMinutes(), questions);
    }

    private QuizAttemptResponse toResponse(QuizAttempt a, List<QuizAttemptResponse.AnswerResult> results) {
        return new QuizAttemptResponse(a.getId(), a.getUserId(), a.getQuizId(),
                a.getScore(), a.getTotalPoints(), a.getPercentage(), a.isPassed(),
                a.getStatus(), a.getStartedAt(), a.getSubmittedAt(), results);
    }
}
