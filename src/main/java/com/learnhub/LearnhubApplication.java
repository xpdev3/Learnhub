package com.learnhub;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

/**
 * LearnHub - Learning Management System backend.
 * Coaching institute for Java, JavaScript and DSA.
 */
@SpringBootApplication
@EnableJpaAuditing
public class LearnhubApplication {

    public static void main(String[] args) {
        SpringApplication.run(LearnhubApplication.class, args);
    }
}
