package com.learnhub.repository;

import com.learnhub.entity.SscExam;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SscExamRepository extends JpaRepository<SscExam, Long> {
    Optional<SscExam> findByCode(String code);
}
