package com.matchmysize.admin.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import com.matchmysize.admin.infrastructure.AdminRepository.Account;
import com.matchmysize.identity.infrastructure.AppUserRepository;
import com.matchmysize.profile.infrastructure.ProfileRepository;
import com.matchmysize.shared.config.JsonMaps;
import com.matchmysize.shared.measurement.MeasurementUnits;
import org.springframework.stereotype.Component;

@Component
public class AdminCustomerProfiles {
    public record CustomerProfile(Person self, List<Person> familyMembers) {}

    public record Person(
        String id, String name, String relation, String gender, String preferredClothing, String preferredClothingLabel,
        String email, String phone, String address, String updatedAt, List<MeasurementProfile> measurementProfiles
    ) {}

    public record MeasurementProfile(
        String key, String clothing, String clothingLabel, String gender, String unit,
        boolean active, List<Measurement> measurements
    ) {}

    public record Measurement(String key, String label, BigDecimal value, boolean primary) {}

    private final AppUserRepository users;
    private final ProfileRepository profiles;
    private final JsonMaps jsonMaps;

    public AdminCustomerProfiles(AppUserRepository users, ProfileRepository profiles, JsonMaps jsonMaps) {
        this.users = users;
        this.profiles = profiles;
        this.jsonMaps = jsonMaps;
    }

    public CustomerProfile read(Account account) {
        var data = users.findById(account.id()).map(user -> user.profileData()).orElseGet(Map::of);
        var measurements = profiles.findMeasurements(account.id()).orElseGet(Map::of);
        var self = new Person(
            Long.toString(account.id()), account.name(), null, text(measurements.get("gender"), data.get("gender")),
            text(measurements.get("preferredClothing"), data.get("preferredClothing")),
            text(measurements.get("preferredClothingLabel"), data.get("preferredClothingLabel")),
            account.email(), text(data.get("phoneNumber"), account.phone()), account.address(),
            text(measurements.get("updatedAt"), data.get("updatedAt")), measurementProfiles(data, measurements)
        );
        var family = profiles.findFamilyMembers(account.id()).stream()
            .map(member -> {
                var memberData = member.data();
                var fullName = String.join(" ", Stream.of(text(memberData.get("firstName")), text(memberData.get("lastName")))
                    .filter(part -> part != null).toList());
                return new Person(
                    member.memberKey(), text(fullName, memberData.get("displayName")), text(memberData.get("relation")),
                    text(memberData.get("gender")), text(memberData.get("preferredClothing")),
                    text(memberData.get("preferredClothingLabel")), text(memberData.get("email")),
                    text(memberData.get("phoneNumber")), text(memberData.get("address")), text(memberData.get("updatedAt")),
                    measurementProfiles(memberData, Map.of())
                );
            }).toList();
        return new CustomerProfile(self, family);
    }

    private List<MeasurementProfile> measurementProfiles(Map<String, Object> profile, Map<String, Object> saved) {
        var activeKey = text(saved.get("activeProfileKey"), profile.get("activeMeasurementProfileKey"),
            profile.get("measurementProfileKey"));
        var named = jsonMaps.asMap(profile.get("measurementProfiles"));
        named.putAll(jsonMaps.asMap(saved.get("profiles")));
        var currentUnit = text(saved.get("unit"), profile.get("unit"), MeasurementUnits.CANONICAL_UNIT);
        var gender = text(saved.get("gender"), profile.get("gender"));
        var result = new ArrayList<MeasurementProfile>();

        named.forEach((key, raw) -> {
            var entry = jsonMaps.asMap(raw);
            if (!entry.isEmpty()) {
                result.add(new MeasurementProfile(
                    key, text(entry.get("preferredClothing")), text(entry.get("preferredClothingLabel")),
                    text(entry.get("gender"), gender), unit(text(entry.get("unit"), currentUnit)),
                    key.equals(activeKey), measurements(entry)
                ));
            }
        });

        // Older records may store the current measurements directly on the person.
        var current = measurements(saved);
        var currentSource = saved;
        if (current.isEmpty()) {
            current = measurements(profile);
            currentSource = profile;
        }
        if (!current.isEmpty() && result.stream().noneMatch(entry -> entry.active() && !entry.measurements().isEmpty())) {
            result.removeIf(MeasurementProfile::active);
            result.add(new MeasurementProfile(
                activeKey == null ? "" : activeKey, text(currentSource.get("preferredClothing"), profile.get("preferredClothing")),
                text(currentSource.get("preferredClothingLabel"), profile.get("preferredClothingLabel")),
                text(currentSource.get("gender"), gender), unit(text(currentSource.get("unit"), currentUnit)), true, current
            ));
        }
        return result.stream().sorted(Comparator.comparing(MeasurementProfile::active).reversed()).toList();
    }

    private List<Measurement> measurements(Map<String, Object> entry) {
        var labels = jsonMaps.asMap(entry.get("measurementDisplayNames"));
        var primary = entry.get("primaryMeasurementKeys") instanceof List<?> keys ? keys : List.of();
        var values = new ArrayList<Measurement>();
        jsonMaps.asMap(entry.get("measurements")).forEach((key, raw) -> {
            try {
                var value = new BigDecimal(String.valueOf(raw));
                if (value.signum() > 0) values.add(new Measurement(key, text(labels.get(key)), value, primary.contains(key)));
            } catch (NumberFormatException ignored) {
                // Imported profiles can contain empty or non-numeric fields.
            }
        });
        return List.copyOf(values);
    }

    private String unit(String source) {
        return MeasurementUnits.usesInches(source) ? "in" : MeasurementUnits.CANONICAL_UNIT;
    }

    private String text(Object... candidates) {
        for (var candidate : candidates) {
            if (candidate instanceof String value && !value.isBlank()) return value.trim();
        }
        return null;
    }
}
