package com.matchmysize.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.matchmysize.admin.application.AdminCustomerProfiles.Measurement;
import com.matchmysize.admin.infrastructure.AdminRepository.Account;
import com.matchmysize.identity.infrastructure.AppUserRepository;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.profile.infrastructure.ProfileRepository;
import com.matchmysize.profile.infrastructure.ProfileRepository.FamilyMember;
import com.matchmysize.shared.config.JsonMaps;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AdminCustomerProfilesTest {
    private final AppUserRepository users = mock(AppUserRepository.class);
    private final ProfileRepository profiles = mock(ProfileRepository.class);
    private final AdminCustomerProfiles view = new AdminCustomerProfiles(users, profiles, new JsonMaps(new JsonMapper()));
    private final Account customer = new Account(21, "customer", "active", "Sam", null, null, null, null, null, OffsetDateTime.now());

    @Test
    void displaysEachNamedProfileAndKeepsFamilyMeasurementsSeparate() {
        when(users.findById(customer.id())).thenReturn(Optional.of(user(Map.of("gender", "Women"))));
        when(profiles.findMeasurements(customer.id())).thenReturn(Optional.of(Map.of(
            "unit", "cm", "activeProfileKey", "women_tops",
            "profiles", Map.of(
                "women_tops", Map.of(
                    "preferredClothing", "tops", "primaryMeasurementKeys", List.of("bust"),
                    "measurementDisplayNames", Map.of("custom_armhole", "Armhole"),
                    "measurements", Map.of("bust", "92.5", "custom_armhole", 43, "length", "")),
                "women_dresses", Map.of("preferredClothing", "dresses", "measurements", Map.of("waist", 71))
            )
        )));
        when(profiles.findFamilyMembers(customer.id())).thenReturn(List.of(new FamilyMember("family-1", Map.of(
            "firstName", "Alex", "relation", "Sibling", "unit", "inches",
            "measurementProfiles", Map.of("men_tops", Map.of("preferredClothing", "tops", "measurements", Map.of("chest", 38)))
        ))));

        var result = view.read(customer);

        assertThat(result.self().measurementProfiles()).hasSize(2);
        var active = result.self().measurementProfiles().getFirst();
        assertThat(active.active()).isTrue();
        assertThat(active.key()).isEqualTo("women_tops");
        assertThat(active.measurements()).containsExactlyInAnyOrder(
            new Measurement("bust", null, new BigDecimal("92.5"), true),
            new Measurement("custom_armhole", "Armhole", new BigDecimal("43"), false)
        );
        var member = result.familyMembers().getFirst();
        assertThat(member.name()).isEqualTo("Alex");
        var familyProfile = member.measurementProfiles().getFirst();
        assertThat(familyProfile.unit()).isEqualTo("in");
        assertThat(familyProfile.measurements()).extracting(Measurement::key).containsExactly("chest");
    }

    @Test
    void readsAPreviousTopLevelMeasurementProfileWithoutASeparateMeasurementRow() {
        when(users.findById(customer.id())).thenReturn(Optional.of(user(Map.of(
            "unit", "in", "preferredClothing", "bottoms", "measurementProfileKey", "legacy_bottoms",
            "measurements", Map.of("waist", "32.5"), "primaryMeasurementKeys", List.of("waist")
        ))));

        var legacy = view.read(customer).self().measurementProfiles().getFirst();

        assertThat(legacy.key()).isEqualTo("legacy_bottoms");
        assertThat(legacy.unit()).isEqualTo("in");
        assertThat(legacy.measurements()).containsExactly(new Measurement("waist", null, new BigDecimal("32.5"), true));
    }

    private AppUser user(Map<String, Object> profile) {
        return new AppUser(customer.id(), UUID.randomUUID(), null, null, null, "customer", "active", profile);
    }
}
