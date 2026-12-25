package com.learnhub.service;

import com.learnhub.dto.request.EnrollmentRequest;
import com.learnhub.dto.request.LessonProgressRequest;
import com.learnhub.dto.response.EnrollmentResponse;
import com.learnhub.dto.response.LessonProgressResponse;
import com.learnhub.entity.Course;
import com.learnhub.entity.Enrollment;
import com.learnhub.entity.EnrollmentStatus;
import com.learnhub.entity.Lesson;
import com.learnhub.entity.LessonProgress;
import com.learnhub.entity.ProgressStatus;
import com.learnhub.exception.BadRequestException;
import com.learnhub.exception.DuplicateResourceException;
import com.learnhub.exception.ResourceNotFoundException;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.EnrollmentRepository;
import com.learnhub.repository.LessonProgressRepository;
import com.learnhub.repository.LessonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class EnrollmentService {

    private final EnrollmentRepository enrollmentRepository;
    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;
    private final LessonProgressRepository progressRepository;

    public EnrollmentService(EnrollmentRepository enrollmentRepository,
                             CourseRepository courseRepository,
                             LessonRepository lessonRepository,
                             LessonProgressRepository progressRepository) {
        this.enrollmentRepository = enrollmentRepository;
        this.courseRepository = courseRepository;
        this.lessonRepository = lessonRepository;
        this.progressRepository = progressRepository;
    }

    @Transactional
    public EnrollmentResponse enroll(EnrollmentRequest req, Long userId) {
        Course course = courseRepository.findById(req.courseId())
                .orElseThrow(() -> new ResourceNotFoundException("Course not found: " + req.courseId()));
        if (enrollmentRepository.existsByUserIdAndCourseId(userId, course.getId())) {
            throw new DuplicateResourceException("Already enrolled in course: " + course.getSlug());
        }
        Enrollment e = new Enrollment();
        e.setUserId(userId);
        e.setCourseId(course.getId());
        e.setStatus(EnrollmentStatus.ACTIVE);
        e.setEnrolledAt(Instant.now());
        return toResponse(enrollmentRepository.save(e));
    }

    public List<EnrollmentResponse> myEnrollments(Long userId) {
        List<Enrollment> list = enrollmentRepository.findByUserId(userId);
        if (list.isEmpty()) return List.of();
        List<Long> courseIds = list.stream().map(Enrollment::getCourseId).toList();
        Map<Long, Course> courses = courseRepository.findAllById(courseIds).stream()
                .collect(Collectors.toMap(Course::getId, Function.identity()));
        return list.stream().map(e -> toResponse(e, courses)).toList();
    }

    public EnrollmentResponse getEnrollment(Long id, Long userId, boolean isAdmin) {
        Enrollment e = enrollmentRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Enrollment not found: " + id));
        if (!isAdmin && !e.getUserId().equals(userId)) {
            throw new BadRequestException("You can only view your own enrollments");
        }
        Course course = courseRepository.findById(e.getCourseId()).orElseThrow();
        return toResponse(e, Map.of(e.getCourseId(), course));
    }

    public List<LessonProgressResponse> getProgress(Long enrollmentId, Long userId, boolean isAdmin) {
        Enrollment e = enrollmentRepository.findById(enrollmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Enrollment not found: " + enrollmentId));
        if (!isAdmin && !e.getUserId().equals(userId)) {
            throw new BadRequestException("You can only view your own progress");
        }
        Map<Long, Lesson> lessons = lessonRepository.findByCourseId(e.getCourseId()).stream()
                .collect(Collectors.toMap(Lesson::getId, Function.identity()));
        return progressRepository.findByEnrollmentId(enrollmentId).stream()
                .map(p -> toResponse(p, lessons.get(p.getLessonId()))).toList();
    }

    @Transactional
    public LessonProgressResponse updateProgress(Long enrollmentId, Long lessonId,
                                                 Long userId, LessonProgressRequest req) {
        Enrollment e = enrollmentRepository.findById(enrollmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Enrollment not found: " + enrollmentId));
        if (!e.getUserId().equals(userId)) {
            throw new BadRequestException("You can only update your own progress");
        }
        Lesson lesson = lessonRepository.findById(lessonId)
                .orElseThrow(() -> new ResourceNotFoundException("Lesson not found: " + lessonId));
        if (!lesson.getCourseId().equals(e.getCourseId())) {
            throw new BadRequestException("Lesson does not belong to the enrolled course");
        }

        LessonProgress progress = progressRepository
                .findByEnrollmentIdAndLessonId(enrollmentId, lessonId)
                .orElseGet(() -> {
                    LessonProgress p = new LessonProgress();
                    p.setEnrollmentId(enrollmentId);
                    p.setLessonId(lessonId);
                    return p;
                });

        progress.setStatus(req.status());
        progress.setProgressPercent(req.progressPercent());
        progress.setLastAccessedAt(Instant.now());
        if (req.status() == ProgressStatus.COMPLETED) {
            progress.setCompletedAt(Instant.now());
        } else {
            progress.setCompletedAt(null);
        }
        LessonProgress saved = progressRepository.save(progress);

        // auto-complete the enrollment when every lesson is done
        long total = lessonRepository.countByCourseId(e.getCourseId());
        long completed = progressRepository
                .findByEnrollmentIdAndStatus(enrollmentId, ProgressStatus.COMPLETED).size();
        if (total > 0 && completed == total) {
            e.setStatus(EnrollmentStatus.COMPLETED);
            e.setCompletedAt(Instant.now());
            enrollmentRepository.save(e);
        } else if (e.getStatus() == EnrollmentStatus.COMPLETED) {
            e.setStatus(EnrollmentStatus.ACTIVE);
            e.setCompletedAt(null);
            enrollmentRepository.save(e);
        }

        return toResponse(saved, lesson);
    }

    // ---- mapping helpers -------------------------------------------------

    private EnrollmentResponse toResponse(Enrollment e) {
        Course course = courseRepository.findById(e.getCourseId()).orElseThrow();
        return toResponse(e, Map.of(e.getCourseId(), course));
    }

    private EnrollmentResponse toResponse(Enrollment e, Map<Long, Course> courses) {
        Course course = courses.get(e.getCourseId());
        long total = lessonRepository.countByCourseId(e.getCourseId());
        long completed = progressRepository
                .findByEnrollmentIdAndStatus(e.getId(), ProgressStatus.COMPLETED).size();
        int pct = total == 0 ? 0 : (int) Math.round(completed * 100.0 / total);
        return new EnrollmentResponse(e.getId(), e.getUserId(), e.getCourseId(),
                course != null ? course.getTitle() : null,
                course != null ? course.getCategory().name() : null,
                e.getStatus(), e.getEnrolledAt(), e.getCompletedAt(),
                (int) completed, (int) total, pct);
    }

    private LessonProgressResponse toResponse(LessonProgress p, Lesson lesson) {
        return new LessonProgressResponse(p.getId(), p.getEnrollmentId(), p.getLessonId(),
                lesson != null ? lesson.getTitle() : null,
                p.getStatus(), p.getProgressPercent(), p.getLastAccessedAt(), p.getCompletedAt());
    }
}
