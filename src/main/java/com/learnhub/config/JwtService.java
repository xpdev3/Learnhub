package com.learnhub.config;

import com.learnhub.entity.Role;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

/**
 * Stateless JWT helper. Claims carried in the token:
 *   sub  = email
 *   userId
 *   role = ROLE_STUDENT | ROLE_ADMIN
 * The secret is supplied via the LH_JWT_SECRET environment variable only.
 */
@Service
public class JwtService {

    @Value("${jwt.secret}")
    private String secret;

    @Value("${jwt.expiration-ms:86400000}")
    private long expirationMs;

    private SecretKey getKey() {
        // HS256 needs a key >= 256 bits; the env secret is expected to be long enough.
        return Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public String generateToken(Long userId, String email, Role role) {
        Map<String, Object> claims = new HashMap<>();
        claims.put("userId", userId);
        claims.put("role", role.name());
        Instant now = Instant.now();
        return Jwts.builder()
                .claims(claims)
                .subject(email)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(expirationMs)))
                .signWith(getKey(), Jwts.SIG.HS256)
                .compact();
    }

    public String generateToken(UserDetails details) {
        UserPrincipal p = (UserPrincipal) details;
        return generateToken(p.getUserId(), p.getEmail(), p.getRole());
    }

    public String extractEmail(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public Long extractUserId(String token) {
        return extractClaim(token, c -> c.get("userId", Long.class));
    }

    public Role extractRole(String token) {
        return Role.valueOf(extractClaim(token, c -> c.get("role", String.class)));
    }

    public <T> T extractClaim(String token, Function<Claims, T> resolver) {
        return resolver.apply(parse(token).getPayload());
    }

    private Claims extractAllClaims(String token) {
        return parse(token).getPayload();
    }

    private io.jsonwebtoken.Jws<Claims> parse(String token) {
        return Jwts.parser().verifyWith(getKey()).build().parseSignedClaims(token);
    }

    /** Returns true when the token parses and is not expired. */
    public boolean isTokenValid(String token) {
        try {
            Claims c = extractAllClaims(token);
            return c.getExpiration() != null && c.getExpiration().after(new Date());
        } catch (Exception e) {
            return false;
        }
    }
}
