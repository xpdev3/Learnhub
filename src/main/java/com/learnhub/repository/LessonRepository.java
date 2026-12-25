package com.learnhub.repository;

import com.learnhub.entity.Lesson;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface LessonRepository extends JpaRepository<Lesson, Long> {
    List<Lesson> findByCourseIdOrderByPositionAsc(Long courseId);
    Optional<Lesson> findByCourseIdAndPosition(Long courseId, int position);
    List<Lesson> findByCourseId(Long courseId);
    long countByCourseId(Long courseId);
}
