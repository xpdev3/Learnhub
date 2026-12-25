package com.learnhub.service;

import com.learnhub.dto.request.CourseRequest;
import com.learnhub.dto.response.CourseResponse;
import com.learnhub.entity.Course;
import com.learnhub.entity.CourseCategory;
import com.learnhub.entity.CourseLevel;
import com.learnhub.exception.DuplicateResourceException;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.LessonRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {

    @Mock CourseRepository courseRepository;
    @Mock LessonRepository lessonRepository;
    @InjectMocks CourseService service;

    private CourseRequest req() {
        return new CourseRequest("Java", "java", "desc", CourseCategory.JAVA,
                CourseLevel.BEGINNER, new BigDecimal("100"), true, 99L);
    }

    @Test
    void createStoresInstructorAndReturnsResponse() {
        when(courseRepository.existsBySlug("java")).thenReturn(false);
        when(courseRepository.save(any(Course.class))).thenAnswer(inv -> inv.getArgument(0));
        when(lessonRepository.countByCourseId(anyLong())).thenReturn(0L);

        CourseResponse r = service.create(req(), 7L);

        assertEquals("java", r.slug());
        assertEquals(99L, r.instructorId());
        verify(courseRepository).save(any(Course.class));
    }

    @Test
    void createRejectsDuplicateSlug() {
        when(courseRepository.existsBySlug("java")).thenReturn(true);
        assertThrows(DuplicateResourceException.class, () -> service.create(req(), 7L));
        verify(courseRepository, never()).save(any());
    }

    @Test
    void deleteRemovesCourse() {
        Course c = new Course(); c.setId(5L);
        when(courseRepository.findById(5L)).thenReturn(Optional.of(c));
        service.delete(5L);
        verify(courseRepository).delete(c);
    }
}
