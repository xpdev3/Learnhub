package com.learnhub.service;

import com.learnhub.dto.request.CourseRequest;
import com.learnhub.dto.request.LessonRequest;
import com.learnhub.dto.response.CourseResponse;
import com.learnhub.dto.response.LessonResponse;
import com.learnhub.entity.Course;
import com.learnhub.entity.Lesson;
import com.learnhub.exception.DuplicateResourceException;
import com.learnhub.exception.ResourceNotFoundException;
import com.learnhub.repository.CourseRepository;
import com.learnhub.repository.LessonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class CourseService {

    private final CourseRepository courseRepository;
    private final LessonRepository lessonRepository;

    public CourseService(CourseRepository courseRepository, LessonRepository lessonRepository) {
        this.courseRepository = courseRepository;
        this.lessonRepository = lessonRepository;
    }

    @Transactional
    public CourseResponse create(CourseRequest req, Long adminId) {
        if (courseRepository.existsBySlug(req.slug())) {
            throw new DuplicateResourceException("Slug already in use: " + req.slug());
        }
        Course c = new Course();
        c.setTitle(req.title());
        c.setSlug(req.slug());
        c.setDescription(req.description());
        c.setCategory(req.category());
        c.setLevel(req.level());
        c.setPrice(req.price());
        c.setPublished(req.published());
        c.setInstructorId(req.instructorId() != null ? req.instructorId() : adminId);
        return toResponse(courseRepository.save(c));
    }

    @Transactional
    public CourseResponse update(Long id, CourseRequest req) {
        Course c = getCourse(id);
        c.setTitle(req.title());
        c.setSlug(req.slug());
        c.setDescription(req.description());
        c.setCategory(req.category());
        c.setLevel(req.level());
        c.setPrice(req.price());
        c.setPublished(req.published());
        c.setInstructorId(req.instructorId());
        return toResponse(courseRepository.save(c));
    }

    @Transactional
    public void delete(Long id) {
        Course c = getCourse(id);
        courseRepository.delete(c); // children cascade via FK ON DELETE CASCADE
    }

    public List<CourseResponse> listPublished() {
        return courseRepository.findByPublishedTrue().stream().map(this::toResponse).toList();
    }

    public List<CourseResponse> listAll() {
        return courseRepository.findAll().stream().map(this::toResponse).toList();
    }

    public CourseResponse getById(Long id) {
        return toResponse(getCourse(id));
    }

    public List<LessonResponse> getLessons(Long courseId) {
        getCourse(courseId); // 404 if missing
        return lessonRepository.findByCourseIdOrderByPositionAsc(courseId).stream()
                .map(this::toLessonResponse).toList();
    }

    @Transactional
    public LessonResponse addLesson(Long courseId, LessonRequest req) {
        getCourse(courseId);
        Lesson l = new Lesson();
        l.setCourseId(courseId);
        l.setTitle(req.title());
        l.setContent(req.content());
        l.setVideoUrl(req.videoUrl());
        l.setPosition(req.position());
        l.setDurationMinutes(req.durationMinutes());
        return toLessonResponse(lessonRepository.save(l));
    }

    public Course getCourse(Long id) {
        return courseRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Course not found: " + id));
    }

    private CourseResponse toResponse(Course c) {
        int lessonCount = (int) lessonRepository.countByCourseId(c.getId());
        return new CourseResponse(c.getId(), c.getTitle(), c.getSlug(), c.getDescription(),
                c.getCategory(), c.getLevel(), c.getPrice(), c.isPublished(),
                c.getInstructorId(), lessonCount, c.getCreatedAt());
    }

    private LessonResponse toLessonResponse(Lesson l) {
        return new LessonResponse(l.getId(), l.getCourseId(), l.getTitle(), l.getContent(),
                l.getVideoUrl(), l.getPosition(), l.getDurationMinutes(), l.getCreatedAt());
    }
}
