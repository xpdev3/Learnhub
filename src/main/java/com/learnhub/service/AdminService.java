package com.learnhub.service;

import com.learnhub.dto.response.AdminStudentDetailResponse;
import com.learnhub.dto.response.AdminStudentResponse;
import com.learnhub.entity.Course;
import com.learnhub.entity.Enrollment;
import com.learnhub.entity.Lesson;
import com.learnhub.entity.LessonProgress;
import com.learnhub.entity.ProgressStatus;
import com.learnhub.entity.Quiz;
import com.learnhub.entity.QuizAttempt;
import com.learnhub.entity.Role;
import com.learnhub.entity.User;
import com.learnhub.exception.ResourceNotFoundException;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.EnrollmentRepository;
import com.learnhub.repository.LessonProgressRepository;
import com.learnhub.repository.LessonRepository;
import com.learnhub.repository.QuizAttemptRepository;
import com.learnhub.repository.QuizRepository;
import com.learnhub.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class AdminService {

    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final LessonProgressRepository progressRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository attemptRepository;

    public AdminService(UserRepository userRepository, CourseRepository courseRepository,
                        LessonRepository lessonRepository, EnrollmentRepository enrollmentRepository,
                        LessonProgressRepository progressRepository,
                        QuizRepository quizRepository, QuizAttemptRepository attemptRepository) {
        this.userRepository = userRepository;
        this.courseRepository = courseRepository;
        this.lessonRepository = lessonRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.progressRepository = progressRepository;
        this.quizRepository = quizRepository;
        this.attemptRepository = attemptRepository;
    }

    public Map<String, Long> getStats() {
        return Map.of(
                "totalUsers", userRepository.count(),
                "totalStudents", userRepository.countByRole(Role.ROLE_STUDENT),
                "totalAdmins", userRepository.countByRole(Role.ROLE_ADMIN),
                "totalCourses", courseRepository.count(),
                "publishedCourses", (long) courseRepository.findByPublishedTrue().size(),
                "totalLessons", lessonRepository.count(),
                "totalEnrollments", enrollmentRepository.count(),
                "totalQuizzes", quizRepository.count(),
                "totalQuizAttempts", attemptRepository.count()
        );
    }

    /** Every student with overall progress and per-course enrolment summaries. */
    public List<AdminStudentResponse> getStudents() {
        List<User> students = userRepository.findByRoleOrderByCreatedAtAsc(Role.ROLE_STUDENT);
        if (students.isEmpty()) return List.of();

        Map<Long, Course> courses = courseRepository.findAll().stream()
                .collect(Collectors.toMap(Course::getId, Function.identity()));
        Map<Long, Integer> lessonCountByCourse = lessonRepository.findAll().stream()
                .collect(Collectors.toMap(Lesson::getCourseId, l -> 1, Integer::sum));
        Map<Long, List<Enrollment>> enrollmentsByUser = enrollmentRepository.findAll().stream()
                .collect(Collectors.groupingBy(Enrollment::getUserId));
        Map<Long, List<LessonProgress>> progressByEnrollment = progressRepository.findAll().stream()
                .collect(Collectors.groupingBy(LessonProgress::getEnrollmentId));

        List<AdminStudentResponse> out = new ArrayList<>();
        for (User student : students) {
            List<Enrollment> enrollments = new ArrayList<>(
                    enrollmentsByUser.getOrDefault(student.getId(), List.of()));
            enrollments.sort(Comparator.comparing(Enrollment::getEnrolledAt,
                    Comparator.nullsLast(Comparator.naturalOrder())));

            List<AdminStudentResponse.EnrollmentSummary> summaries = new ArrayList<>();
            int completedSum = 0;
            int totalSum = 0;
            Instant lastActive = null;
            for (Enrollment e : enrollments) {
                List<LessonProgress> progress = progressByEnrollment.getOrDefault(e.getId(), List.of());
                int completed = (int) progress.stream()
                        .filter(p -> p.getStatus() == ProgressStatus.COMPLETED).count();
                int total = lessonCountByCourse.getOrDefault(e.getCourseId(), 0);
                completedSum += completed;
                totalSum += total;
                for (LessonProgress p : progress) {
                    if (p.getLastAccessedAt() != null
                            && (lastActive == null || p.getLastAccessedAt().isAfter(lastActive))) {
                        lastActive = p.getLastAccessedAt();
                    }
                }
                Course course = courses.get(e.getCourseId());
                summaries.add(new AdminStudentResponse.EnrollmentSummary(
                        e.getId(), e.getCourseId(),
                        course != null ? course.getTitle() : null,
                        course != null ? course.getCategory().name() : null,
                        e.getStatus(), percent(completed, total), completed, total,
                        e.getEnrolledAt(), e.getCompletedAt()));
            }
            out.add(new AdminStudentResponse(
                    student.getId(), student.getEmail(), student.getFullName(), student.getRole(),
                    student.getCreatedAt(), enrollments.size(), percent(completedSum, totalSum),
                    lastActive, summaries));
        }
        return out;
    }

    /** One student's full reading history: per-lesson status plus quiz attempts. */
    public AdminStudentDetailResponse getStudentDetail(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        Map<Long, Course> courses = courseRepository.findAll().stream()
                .collect(Collectors.toMap(Course::getId, Function.identity()));
        Map<Long, Quiz> quizzes = quizRepository.findAll().stream()
                .collect(Collectors.toMap(Quiz::getId, Function.identity()));

        List<Enrollment> enrollments = new ArrayList<>(enrollmentRepository.findByUserId(userId));
        enrollments.sort(Comparator.comparing(Enrollment::getEnrolledAt,
                Comparator.nullsLast(Comparator.naturalOrder())));

        List<AdminStudentDetailResponse.EnrollmentDetail> enrollmentDetails = new ArrayList<>();
        for (Enrollment e : enrollments) {
            List<Lesson> lessons = lessonRepository.findByCourseIdOrderByPositionAsc(e.getCourseId());
            Map<Long, LessonProgress> progressByLesson = progressRepository.findByEnrollmentId(e.getId())
                    .stream().collect(Collectors.toMap(LessonProgress::getLessonId, Function.identity(), (a, b) -> a));
            int completed = (int) progressByLesson.values().stream()
                    .filter(p -> p.getStatus() == ProgressStatus.COMPLETED).count();

            List<AdminStudentDetailResponse.LessonProgressDetail> lessonDetails = new ArrayList<>();
            for (Lesson lesson : lessons) {
                LessonProgress p = progressByLesson.get(lesson.getId());
                lessonDetails.add(new AdminStudentDetailResponse.LessonProgressDetail(
                        lesson.getId(), lesson.getTitle(), lesson.getPosition(),
                        p != null ? p.getStatus() : ProgressStatus.NOT_STARTED,
                        p != null ? p.getProgressPercent() : 0,
                        p != null ? p.getLastAccessedAt() : null,
                        p != null ? p.getCompletedAt() : null));
            }
            Course course = courses.get(e.getCourseId());
            enrollmentDetails.add(new AdminStudentDetailResponse.EnrollmentDetail(
                    e.getId(), e.getCourseId(),
                    course != null ? course.getTitle() : null,
                    course != null ? course.getCategory().name() : null,
                    e.getStatus(), percent(completed, lessons.size()), completed, lessons.size(),
                    e.getEnrolledAt(), e.getCompletedAt(), lessonDetails));
        }

        List<QuizAttempt> attempts = new ArrayList<>(attemptRepository.findByUserId(userId));
        attempts.sort(Comparator.comparing(QuizAttempt::getStartedAt,
                Comparator.nullsLast(Comparator.naturalOrder())).reversed());
        List<AdminStudentDetailResponse.QuizAttemptSummary> attemptSummaries = new ArrayList<>();
        for (QuizAttempt a : attempts) {
            Quiz quiz = quizzes.get(a.getQuizId());
            Course course = quiz != null ? courses.get(quiz.getCourseId()) : null;
            attemptSummaries.add(new AdminStudentDetailResponse.QuizAttemptSummary(
                    a.getId(), a.getQuizId(), quiz != null ? quiz.getTitle() : null,
                    quiz != null ? quiz.getCourseId() : null,
                    course != null ? course.getTitle() : null,
                    a.getScore(), a.getTotalPoints(), a.getPercentage(), a.isPassed(),
                    a.getStatus(), a.getStartedAt(), a.getSubmittedAt()));
        }

        return new AdminStudentDetailResponse(
                user.getId(), user.getEmail(), user.getFullName(), user.getRole(), user.getCreatedAt(),
                enrollmentDetails, attemptSummaries);
    }

    private static int percent(int completed, int total) {
        return total == 0 ? 0 : (int) Math.round(completed * 100.0 / total);
    }
}
