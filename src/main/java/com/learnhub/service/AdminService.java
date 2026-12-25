package com.learnhub.service;

import com.learnhub.entity.Role;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.EnrollmentRepository;
import com.learnhub.repository.LessonRepository;
import com.learnhub.repository.QuizAttemptRepository;
import com.learnhub.repository.QuizRepository;
import com.learnhub.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
public class AdminService {

    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository attemptRepository;

    public AdminService(UserRepository userRepository, CourseRepository courseRepository,
                        LessonRepository lessonRepository, EnrollmentRepository enrollmentRepository,
                        QuizRepository quizRepository, QuizAttemptRepository attemptRepository) {
        this.userRepository = userRepository;
        this.courseRepository = courseRepository;
        this.lessonRepository = lessonRepository;
        this.enrollmentRepository = enrollmentRepository;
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
}
