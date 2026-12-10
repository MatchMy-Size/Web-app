package com.matchmysize.admin.application;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.matchmysize.admin.infrastructure.AdminRepository;
import com.matchmysize.admin.infrastructure.AdminRepository.Account;
import com.matchmysize.admin.infrastructure.AdminRepository.Chart;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.shared.api.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mockito;

class AdminServiceTest {
    private AdminRepository repository;
    private AdminCustomerProfiles customerProfiles;
    private AdminService service;

    @BeforeEach
    void setup() {
        repository = Mockito.mock(AdminRepository.class);
        customerProfiles = Mockito.mock(AdminCustomerProfiles.class);
        service = new AdminService(repository, customerProfiles);
    }

    @ParameterizedTest
    @CsvSource({"customer, active", "seller, active", "admin, suspended", "super_admin, suspended"})
    void deniesNonAdminOrInactiveAccountsBeforeReadingCustomerData(String role, String status) {
        assertThatThrownBy(() -> service.details(user(role, status), 4))
            .isInstanceOf(ApiException.class).hasMessage("Administrator access is required.");
        verifyNoInteractions(repository, customerProfiles);
    }

    @Test
    void acceptsExistingSuperAdminsAndAuditsSuspension() {
        var admin = user("super_admin", "active");
        when(repository.account(4, true)).thenReturn(Optional.of(seller("active")));
        when(repository.account(4, false)).thenReturn(Optional.of(seller("suspended")));

        service.setStatus(admin, 4, "suspended");

        verify(repository).updateStatus(4, "suspended");
        verify(repository).recordActivity(admin.id(), 4, "Account suspended", null);
    }

    @Test
    void limitsChartVisibilityChangesToTheSelectedSellersCharts() {
        var admin = user("admin", "active");
        var chartId = UUID.randomUUID();
        when(repository.account(4, true)).thenReturn(Optional.of(seller("active")));
        when(repository.charts(4)).thenReturn(List.of(new Chart(chartId, "Tops", "tops", "Women", 3, false)));
        when(repository.updateChartVisibility(chartId, true)).thenReturn(true);

        assertThatThrownBy(() -> service.setChartHidden(admin, 4, UUID.randomUUID(), true))
            .isInstanceOf(ApiException.class).hasMessage("Size chart not found for this seller.");
        service.setChartHidden(admin, 4, chartId, true);

        verify(repository).updateChartVisibility(chartId, true);
        verify(repository).recordActivity(admin.id(), 4, "Size chart hidden", "Tops");
    }

    private static AppUser user(String role, String status) {
        return new AppUser(1, UUID.randomUUID(), null, "fixture@example.com", null, role, status, Map.of());
    }

    private static Account seller(String status) {
        return new Account(4, "seller", status, "Seller", "Fixture", "shop@example.com",
            "shop@example.com", null, null, OffsetDateTime.parse("2026-12-01T00:00:00Z"));
    }
}
