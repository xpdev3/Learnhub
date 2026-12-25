package com.learnhub.config;

import com.learnhub.entity.Role;
import com.learnhub.entity.User;
import com.learnhub.repository.UserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

/** Loads a {@link UserPrincipal} by email for authentication. */
@Service
public class UserDetailsServiceImpl implements UserDetailsService {

    private final UserRepository userRepository;

    public UserDetailsServiceImpl(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String email) throws UsernameNotFoundException {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + email));
        return toPrincipal(user);
    }

    public static UserPrincipal toPrincipal(User user) {
        return new UserPrincipal(user.getId(), user.getEmail(), user.getRole());
    }

    public static Role roleOf(UserDetails details) {
        return ((UserPrincipal) details).getRole();
    }
}
