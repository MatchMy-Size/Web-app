package com.matchmysize.admin.api;

import java.util.UUID;

import com.matchmysize.admin.application.AdminService;
import com.matchmysize.admin.application.AdminService.AccountDetails;
import com.matchmysize.admin.application.AdminService.AccountPage;
import com.matchmysize.admin.infrastructure.AdminRepository.Overview;
import com.matchmysize.identity.application.IdentityService;
import com.matchmysize.shared.api.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
    record ProfileRequest(
        @NotBlank @Size(max = 160) String name,
        @Size(max = 160) String businessName,
        @Email @Size(max = 254) String email,
        @Size(max = 500) String address
    ) {}
    record StatusRequest(@NotBlank @Pattern(regexp = "active|suspended") String status) {}
    record VisibilityRequest(@NotNull Boolean hidden) {}

    private final IdentityService identities;
    private final AdminService admin;

    public AdminController(IdentityService identities, AdminService admin) {
        this.identities = identities;
        this.admin = admin;
    }

    @GetMapping("/overview")
    ApiResponse<Overview> overview(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.success(admin.overview(identities.currentUser(jwt)));
    }

    @GetMapping("/accounts")
    ApiResponse<AccountPage> accounts(
        @AuthenticationPrincipal Jwt jwt,
        @RequestParam @Pattern(regexp = "customer|seller") String role,
        @RequestParam(defaultValue = "") @Pattern(regexp = "|active|suspended") String status,
        @RequestParam(defaultValue = "") @Size(max = 200) String search,
        @RequestParam(defaultValue = "1") @Min(1) @Max(1_000_000) int page
    ) {
        return ApiResponse.success(admin.search(identities.currentUser(jwt), role, status, search, page));
    }

    @GetMapping("/accounts/{id}")
    ApiResponse<AccountDetails> details(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return ApiResponse.success(admin.details(identities.currentUser(jwt), id));
    }

    @PatchMapping("/accounts/{id}/profile")
    ApiResponse<AccountDetails> updateProfile(
        @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody ProfileRequest request
    ) {
        return ApiResponse.success(admin.updateProfile(identities.currentUser(jwt), id,
            new AdminService.ProfileChange(request.name(), request.businessName(), request.email(), request.address())));
    }

    @PatchMapping("/accounts/{id}/status")
    ApiResponse<AccountDetails> updateStatus(
        @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody StatusRequest request
    ) {
        return ApiResponse.success(admin.setStatus(identities.currentUser(jwt), id, request.status()));
    }

    @PatchMapping("/accounts/{id}/charts/{chartId}/visibility")
    ApiResponse<AccountDetails> updateChart(
        @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @PathVariable UUID chartId,
        @Valid @RequestBody VisibilityRequest request
    ) {
        return ApiResponse.success(admin.setChartHidden(identities.currentUser(jwt), id, chartId, request.hidden()));
    }

    @PatchMapping("/accounts/{id}/review/visibility")
    ApiResponse<AccountDetails> updateReview(
        @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody VisibilityRequest request
    ) {
        return ApiResponse.success(admin.setReviewHidden(identities.currentUser(jwt), id, request.hidden()));
    }
}
