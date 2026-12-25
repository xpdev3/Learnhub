package com.learnhub.service;

import com.learnhub.dto.request.EnrollmentRequest;
import com.learnhub.dto.request.LessonProgressRequest;
import com.learnhub.dto.response.EnrollmentResponse;
import com.learnhub.entity.Course;
import com.learnhub.entity.Enrollment;
import com.learnhub.entity.EnrollmentStatus;
import com.learnhub.entity.Lesson;
import com.learnhub.entity.LessonProgress;
import com.learnhub.entity.ProgressStatus;
import com.learnhub.exception.BadRequestException;
import com.learnhub.exception.DuplicateResourceException;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.EnrollmentRepository;
import com.learnhub.repository.LessonProgressRepository;
import com.learnhub.repository.LessonRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EnrollmentServiceTest {

    @Mock EnrollmentRepository enrollmentRepository;
    @Mock CourseRepository courseRepository;
    @Mock LessonRepository lessonRepository;
    @Mock LessonProgressRepository progressRepository;
    @InjectMocks EnrollmentService service;

    @Test
    void enrollCreatesActiveEnrollment() {
        Course course = new Course(); course.setId(10L); course.setSlug("java");
        when(courseRepository.findById(10L)).thenReturn(Optional.of(course));
        when(enrollmentRepository.existsByUserIdAndCourseId(1L, 10L)).thenReturn(false);
        when(enrollmentRepository.save(any(Enrollment.class))).thenAnswer(i -> i.getArgument(0));

        EnrollmentResponse r = service.enroll(new EnrollmentRequest(10L), 1L);

        assertEquals(EnrollmentStatus.ACTIVE, r.status());
        assertNotNull(r.enrolledAt());
        verify(enrollmentRepository).save(any(Enrollment.class));
    }

    @Test
    void enrollRejectsDuplicate() {
        Course course = new Course(); course.setId(10L);
        when(courseRepository.findById(10L)).thenReturn(Optional.of(course));
        when(enrollmentRepository.existsByUserIdAndCourseId(1L, 10L)).thenReturn(true);
        assertThrows(DuplicateResourceException.class, () -> service.enroll(new EnrollmentRequest(10L), 1L));
    }

    @Test
    void updateProgressAutoCompletesEnrollmentWhenAllLessonsDone() {
        Enrollment e = new Enrollment(); e.setId(100L); e.setUserId(1L); e.setCourseId(10L);
        e.setStatus(EnrollmentStatus.ACTIVE); e.setEnrolledAt(Instant.now());
        Lesson lesson = new Lesson(); lesson.setId(200L); lesson.setCourseId(10L);
        Course course = new Course(); course.setId(10L); course.setTitle("Java"); course.setCategory(com.learnhub.entity.CourseCategory.JAVA);

        when(enrollmentRepository.findById(100L)).thenReturn(Optional.of(e));
        when(lessonRepository.findById(200L)).thenReturn(Optional.of(lesson));
        when(progressRepository.findByEnrollmentIdAndLessonId(100L, 200L)).thenReturn(Optional.empty());
        when(progressRepository.save(any(LessonProgress.class))).thenAnswer(i -> i.getArgument(0));
        when(lessonRepository.countByCourseId(10L)).thenReturn(1L);
        // simulate the progress row being counted as COMPLETED
        when(progressRepository.findByEnrollmentIdAndStatus(100L, ProgressStatus.COMPLETED))
                .thenReturn(List.of(new LessonProgress()));
        when(courseRepository.findById(10L)).thenReturn(Optional.of(course));
        when(enrollmentRepository.save(any(Enrollment.class))).thenAnswer(i -> i.getArgument(0));

        service.updateProgress(100L, 200L, 1L,
                new LessonProgressRequest(ProgressStatus.COMPLETED, 100));

        assertEquals(EnrollmentStatus.COMPLETED, e.getStatus());
        assertNotNull(e.getCompletedAt());
        verify(enrollmentRepository).save(e);
    }

    @Test
    void updateProgressRejectsOtherStudentsLesson() {
        Enrollment e = new Enrollment(); e.setId(100L); e.setUserId(1L); e.setCourseId(10L);
        Lesson lesson = new Lesson(); lesson.setId(200L); lesson.setCourseId(999L); // different course

        when(enrollmentRepository.findById(100L)).thenReturn(Optional.of(e));
        when(lessonRepository.findById(200L)).thenReturn(Optional.of(lesson));

        assertThrows(BadRequestException.class,
                () -> service.updateProgress(100L, 200L, 1L,
                        new LessonProgressRequest(ProgressStatus.COMPLETED, 100)));
    }
}
