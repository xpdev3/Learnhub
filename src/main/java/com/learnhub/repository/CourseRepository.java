package com.learnhub.repository;

import com.learnhub.entity.Course;
import com.learnhub.entity.CourseCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CourseRepository extends JpaRepository<Course, Long> {
    List<Course> findByPublishedTrue();
    List<Course> findByCategory(CourseCategory category);
    List<Course> findByInstructorId(Long instructorId);
    boolean existsBySlug(String slug);
}
