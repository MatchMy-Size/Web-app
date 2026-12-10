package com.matchmysize.admin.application;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import com.matchmysize.admin.application.AdminCustomerProfiles.CustomerProfile;
import com.matchmysize.admin.infrastructure.AdminRepository;
import com.matchmysize.admin.infrastructure.AdminRepository.Account;
import com.matchmysize.admin.infrastructure.AdminRepository.Activity;
import com.matchmysize.admin.infrastructure.AdminRepository.Chart;
import com.matchmysize.admin.infrastructure.AdminRepository.FitFeedback;
import com.matchmysize.admin.infrastructure.AdminRepository.Overview;
import com.matchmysize.admin.infrastructure.AdminRepository.Review;
import com.matchmysize.identity.application.IdentityService;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.shared.api.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminService {
    private static final int PAGE_SIZE = 20;

    public record AccountPage(List<Account> accounts, long total, int page, int pageSize) {}
    public record AccountDetails(Account account, List<Chart> charts, CustomerRecords customer, List<Activity> activity) {}
    public record CustomerRecords(
        boolean hasMeasurements, int familyMembers, List<FitFeedback> fitFeedback, Review review, CustomerProfile profile
    ) {}
    public record ProfileChange(String name, String businessName, String email, String address) {}

    private final AdminRepository repository;
    private final AdminCustomerProfiles customerProfiles;

    public AdminService(AdminRepository repository, AdminCustomerProfiles customerProfiles) {
        this.repository = repository;
        this.customerProfiles = customerProfiles;
    }

    @Transactional(readOnly = true)
    public Overview overview(AppUser admin) {
        requireAdmin(admin);
        return repository.overview();
    }

    @Transactional(readOnly = true)
    public AccountPage search(AppUser admin, String role, String status, String query, int page) {
        requireAdmin(admin);
        var term = query.trim();
        return new AccountPage(repository.accounts(role, status, term, (page - 1) * PAGE_SIZE, PAGE_SIZE),
            repository.accountCount(role, status, term), page, PAGE_SIZE);
    }

    @Transactional(readOnly = true)
    public AccountDetails details(AppUser admin, long id) {
        requireAdmin(admin);
        return details(account(id, false));
    }

    @Transactional
    public AccountDetails updateProfile(AppUser admin, long id, ProfileChange input) {
        requireAdmin(admin);
        var account = account(id, true);
        var email = optionalText(input.email());
        var name = input.name().trim();
        var changes = new LinkedHashMap<String, Object>();
        if (!Objects.equals(name, account.name())) {
            changes.put("displayName", name);
            if ("seller".equals(account.role())) {
                changes.put("contactName", name);
            } else {
                changes.put("firstName", name);
                changes.put("lastName", null);
            }
        }
        if (!Objects.equals(email, account.email())) changes.put("email", email);
        if ("seller".equals(account.role())) {
            var business = optionalText(input.businessName());
            if (business == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "business_name_required", "Enter a business name.");
            }
            if (!Objects.equals(business, account.businessName())) {
                changes.put("businessName", business);
                changes.put("brandName", business);
                repository.renameCatalogBrand(id, business);
            }
            var address = optionalText(input.address());
            if (!Objects.equals(address, account.address())) changes.put("address", address);
        }
        if (!changes.isEmpty()) {
            repository.updateProfile(id, email, changes);
            repository.recordActivity(admin.id(), id, "Profile updated", null);
        }
        return details(account(id, false));
    }

    @Transactional
    public AccountDetails setStatus(AppUser admin, long id, String status) {
        requireAdmin(admin);
        var account = account(id, true);
        if (!status.equals(account.status())) {
            repository.updateStatus(id, status);
            repository.recordActivity(admin.id(), id, "suspended".equals(status) ? "Account suspended" : "Account reactivated", null);
        }
        return details(account(id, false));
    }

    @Transactional
    public AccountDetails setChartHidden(AppUser admin, long id, UUID chartId, boolean hidden) {
        requireAdmin(admin);
        var account = account(id, true);
        var chart = "seller".equals(account.role()) ? repository.charts(id).stream()
            .filter(candidate -> candidate.id().equals(chartId)).findFirst().orElse(null) : null;
        if (chart == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "chart_not_found", "Size chart not found for this seller.");
        }
        if (repository.updateChartVisibility(chartId, hidden)) {
            repository.recordActivity(admin.id(), id, hidden ? "Size chart hidden" : "Size chart restored", chart.name());
        }
        return details(account);
    }

    @Transactional
    public AccountDetails setReviewHidden(AppUser admin, long id, boolean hidden) {
        requireAdmin(admin);
        var account = account(id, true);
        if (!"customer".equals(account.role())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "review_not_found", "Customer review not found.");
        }
        if (repository.updateReviewVisibility(id, hidden ? "HIDDEN" : "PUBLISHED")) {
            repository.recordActivity(admin.id(), id, hidden ? "Website review hidden" : "Website review restored", null);
        }
        var result = details(account);
        if (result.customer().review() == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "review_not_found", "Customer review not found.");
        }
        return result;
    }

    private void requireAdmin(AppUser user) {
        if (!IdentityService.hasAdminRole(user) || !"active".equals(user.status())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "admin_access_required", "Administrator access is required.");
        }
    }

    private Account account(long id, boolean forUpdate) {
        return repository.account(id, forUpdate)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "account_not_found", "Customer or seller account not found."));
    }

    private AccountDetails details(Account account) {
        var seller = "seller".equals(account.role());
        return new AccountDetails(account, seller ? repository.charts(account.id()) : List.of(),
            seller ? null : customerRecords(account), repository.activity(account.id()));
    }

    private CustomerRecords customerRecords(Account account) {
        var profile = customerProfiles.read(account);
        var feedback = repository.customerFeedback(account.id());
        var hasMeasurements = profile.self().measurementProfiles().stream()
            .anyMatch(entry -> !entry.measurements().isEmpty());
        return new CustomerRecords(hasMeasurements, profile.familyMembers().size(), feedback.fitFeedback(), feedback.review(), profile);
    }

    private String optionalText(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
