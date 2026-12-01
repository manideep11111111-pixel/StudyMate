package com.studymate.controller;

import com.studymate.model.User;
import com.studymate.repository.UserRepository;
import com.studymate.service.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    private final UserRepository userRepository;
    private final JwtService jwtService;

    public AuthController(UserRepository userRepository, JwtService jwtService) {
        this.userRepository = userRepository;
        this.jwtService = jwtService;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> request) {
        String email = request.getOrDefault("email", "").trim().toLowerCase();
        String password = request.getOrDefault("password", "");

        if (email.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("detail", "Email and password are required."));
        }

        Optional<User> existing = userRepository.findByEmail(email);
        if (existing.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("detail", "Invalid email or password."));
        }

        User user = existing.get();
        if (!verifyPassword(password, user.getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("detail", "Invalid email or password."));
        }

        return ResponseEntity.ok(withToken(user));
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> request) {
        String name = request.getOrDefault("name", "").trim();
        String email = request.getOrDefault("email", "").trim().toLowerCase();
        String password = request.getOrDefault("password", "");
        String targetExam = request.getOrDefault("targetExam", "Computer Science Finals");

        if (name.isEmpty() || email.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("detail", "Name, email, and password are required."));
        }
        if (!email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("detail", "Please enter a valid email address."));
        }
        if (password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("detail", "Password must be at least 6 characters long."));
        }

        if (userRepository.findByEmail(email).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("detail", "An account with this email already exists."));
        }

        User newUser = userRepository.save(User.builder()
                .id("usr_" + UUID.randomUUID().toString().substring(0, 8))
                .email(email)
                .name(name)
                .passwordHash(hashPassword(password))
                .targetExam(targetExam)
                .role("student")
                .initials(computeInitials(name))
                .avatarBg("from-pink-600 to-purple-600")
                .createdAt(LocalDateTime.now())
                .build());
        return ResponseEntity.ok(withToken(newUser));
    }

    @PostMapping("/demo")
    public ResponseEntity<?> demoLogin() {
        User demo = userRepository.findByEmail("alex.chen@university.edu")
                .orElseGet(() -> userRepository.save(User.builder()
                        .id("usr_guest_demo")
                        .name("Alex Chen")
                        .email("alex.chen@university.edu")
                        .passwordHash(hashPassword("password123"))
                        .targetExam("Computer Systems & OS Finals")
                        .role("student")
                        .initials("AC")
                        .avatarBg("from-emerald-500 to-teal-600")
                        .createdAt(LocalDateTime.now())
                        .build()));
        return ResponseEntity.ok(withToken(demo));
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String userId = jwtService.requireUserId(authorization);
        return userRepository.findById(userId)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("detail", "User not found.")));
    }

    @PatchMapping("/profile")
    public ResponseEntity<?> updateProfile(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, String> request) {
        String userId = jwtService.requireUserId(authorization);
        Optional<User> existing = userRepository.findById(userId);
        if (existing.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", "User not found."));
        }
        User user = existing.get();
        String name = request.getOrDefault("name", "").trim();
        String targetExam = request.getOrDefault("targetExam", "").trim();
        if (!name.isEmpty()) {
            user.setName(name);
            user.setInitials(computeInitials(name));
        }
        if (!targetExam.isEmpty()) {
            user.setTargetExam(targetExam);
        }
        return ResponseEntity.ok(userRepository.save(user));
    }

    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, String> request) {
        String userId = jwtService.requireUserId(authorization);
        String currentPassword = request.getOrDefault("currentPassword", "");
        String newPassword = request.getOrDefault("newPassword", "");

        if (currentPassword.isEmpty() || newPassword.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("detail", "Current and new passwords are required."));
        }
        if (newPassword.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("detail", "New password must be at least 6 characters long."));
        }

        Optional<User> existing = userRepository.findById(userId);
        if (existing.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", "User not found."));
        }
        User user = existing.get();
        if (!verifyPassword(currentPassword, user.getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("detail", "Current password is incorrect."));
        }
        user.setPasswordHash(hashPassword(newPassword));
        userRepository.save(user);
        return ResponseEntity.ok(Map.of("status", "password_updated"));
    }

    private Map<String, Object> withToken(User user) {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("id", user.getId());
        res.put("name", user.getName());
        res.put("email", user.getEmail());
        res.put("targetExam", user.getTargetExam());
        res.put("role", user.getRole());
        res.put("initials", user.getInitials());
        res.put("avatarBg", user.getAvatarBg());
        res.put("createdAt", user.getCreatedAt());
        res.put("token", jwtService.createAccessToken(user.getId(), user.getEmail()));
        return res;
    }

    private String computeInitials(String name) {
        StringBuilder sb = new StringBuilder();
        for (String part : name.trim().split("\\s+")) {
            if (!part.isEmpty() && sb.length() < 2) {
                sb.append(Character.toUpperCase(part.charAt(0)));
            }
        }
        return sb.length() > 0 ? sb.toString() : "ST";
    }

    private String hashPassword(String password) {
        try {
            byte[] salt = new byte[16];
            new SecureRandom().nextBytes(salt);
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 65536, 256);
            byte[] hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            return Base64.getEncoder().encodeToString(salt) + "$" + Base64.getEncoder().encodeToString(hash);
        } catch (Exception e) {
            throw new IllegalStateException("Password hashing failed", e);
        }
    }

    private boolean verifyPassword(String password, String storedHash) {
        if (storedHash == null || !storedHash.contains("$")) return false;
        try {
            String[] parts = storedHash.split("\\$", 2);
            byte[] salt = Base64.getDecoder().decode(parts[0]);
            byte[] expected = Base64.getDecoder().decode(parts[1]);
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 65536, 256);
            byte[] actual = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            return MessageDigest.isEqual(expected, actual);
        } catch (Exception e) {
            return false;
        }
    }
}
