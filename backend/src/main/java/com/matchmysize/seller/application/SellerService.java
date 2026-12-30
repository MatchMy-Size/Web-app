package com.matchmysize.seller.application;

import java.math.BigDecimal;
import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.matchmysize.identity.infrastructure.AppUserRepository;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.seller.infrastructure.SellerRepository;
import com.matchmysize.seller.infrastructure.SellerRepository.ChartCategory;
import com.matchmysize.seller.infrastructure.SellerRepository.ChartMetadata;
import com.matchmysize.seller.infrastructure.SellerRepository.PersistedSize;
import com.matchmysize.shared.api.ApiException;
import com.matchmysize.shared.config.JsonMaps;
import com.matchmysize.shared.measurement.MeasurementUnits;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SellerService {
    public record SellerProfile(
        String businessName,
        String contactName,
        String email,
        String phoneNumber,
        String address,
        String photoUrl,
        String websiteUrl,
        String instagramUrl,
        String facebookUrl,
        String tiktokUrl,
        String role,
        String status
    ) {}

    public record DashboardResponse(SellerProfile profile, long categoryCount, long sizeCount) {}
    public record SizeInput(String catalogId, String sizeLabel, String sizeSystem, BigDecimal sizeKey, Map<String, Object> measurements) {}
    public record ProductDetails(@Size(max = 1000) String imageUrl, @Size(max = 1000) String productUrl) {}
    public record SaveChartCommand(
        String department,
        String mainCategory,
        String productName,
        List<String> productNames,
        List<String> searchTags,
        List<String> measurementKeys,
        String primaryMeasurementKey,
        String subcategory,
        String unit,
        String measurementBasis,
        List<SizeInput> sizes,
        Map<String, String> customMeasurements,
        Map<String, ProductDetails> productDetails
    ) {}
    public record SizeResponse(
        String catalogId,
        String sizeLabel,
        String sizeSystem,
        BigDecimal sizeKey,
        BigDecimal averagePoint,
        Map<String, Object> measurements
    ) {}
    public record SizeChartResponse(
        UUID id,
        String brandName,
        String department,
        String mainCategory,
        String productName,
        List<String> productNames,
        List<String> searchTags,
        String subcategory,
        String unit,
        String measurementBasis,
        List<String> measurementKeys,
        List<String> primaryMeasurementKeys,
        List<SizeResponse> sizes,
        ChartCategory customCategory,
        Map<String, String> customMeasurements,
        Map<String, ProductDetails> productDetails
    ) {}

    private static final Set<String> DEPARTMENTS = Set.of("MEN", "WOMEN", "CHILDREN", "UNISEX");
    private static final Set<String> FIXED_CATEGORIES = Set.of(
        "tops", "bottoms", "shorts", "skirts", "dresses", "jumpsuits",
        "activewear", "innerwear", "swimwear", "suits-jackets"
    );
    private static final Set<String> MEASUREMENT_KEYS = Set.of(
        "neck", "chest", "bust", "shoulder", "sleeve", "length", "waist", "hip", "thigh", "inseam", "outseam"
    );

    private static final Set<String> FIT_KEYS = Set.of("neck", "chest", "bust", "shoulder", "waist", "hip", "thigh");

    private final SellerRepository sellers;
    private final AppUserRepository users;
    private final JsonMaps jsonMaps;

    public SellerService(SellerRepository sellers, AppUserRepository users, JsonMaps jsonMaps) {
        this.sellers = sellers;
        this.users = users;
        this.jsonMaps = jsonMaps;
    }

    @Transactional(readOnly = true)
    public DashboardResponse dashboard(AppUser appUser) {
        requireSeller(appUser);
        var stats = sellers.dashboardStats(appUser.id());
        return new DashboardResponse(profile(appUser), stats.categoryCount(), stats.sizeCount());
    }

    @Transactional
    public SellerProfile updateProfile(AppUser appUser, Map<String, Object> payload) {
        requireSeller(appUser);
        var current = jsonMaps.copy(appUser.profileData());
        current.put("businessName", requiredText(payload.get("businessName"), "Business name is required."));
        current.put("brandName", current.get("businessName"));
        current.put("contactName", requiredText(payload.get("contactName"), "Contact name is required."));
        current.put("displayName", current.get("contactName"));
        putOptional(current, "email", payload.get("email"));
        putOptional(current, "phoneNumber", payload.get("phoneNumber"));
        putOptional(current, "address", payload.get("address"));
        putOptional(current, "photoURL", payload.get("photoUrl"));
        putOptional(current, "websiteUrl", normalizePublicUrl(payload.get("websiteUrl"), "Website"));
        putOptional(current, "instagramUrl", normalizePublicUrl(payload.get("instagramUrl"), "Instagram"));
        putOptional(current, "facebookUrl", normalizePublicUrl(payload.get("facebookUrl"), "Facebook"));
        putOptional(current, "tiktokUrl", normalizePublicUrl(payload.get("tiktokUrl"), "TikTok"));
        current.put("role", "seller");
        current.put("updatedAt", Instant.now().toString());
        var updated = users.updateSellerProfile(appUser.id(), current);
        sellers.updateCatalogBranding(
            appUser.id(),
            requiredText(current.get("businessName"), "Business name is required."),
            text(current.get("photoURL"))
        );
        return profile(updated);
    }

    @Transactional(readOnly = true)
    public List<SizeChartResponse> categories(AppUser appUser) {
        requireSeller(appUser);
        var grouped = new LinkedHashMap<UUID, List<SellerRepository.CatalogRow>>();
        sellers.findActiveCatalog(appUser.id()).forEach(row ->
            grouped.computeIfAbsent(row.chartId(), ignored -> new ArrayList<>()).add(row)
        );
        return grouped.values().stream().map(this::chartResponse).toList();
    }

    @Transactional
    public SizeChartResponse createCategory(AppUser appUser, SaveChartCommand command) {
        requireSeller(appUser);
        var chartId = UUID.randomUUID();
        saveChart(appUser, chartId, command, null);
        return findChart(categories(users.findById(appUser.id()).orElseThrow()), chartId);
    }

    @Transactional
    public SizeChartResponse updateCategory(AppUser appUser, UUID chartId, SaveChartCommand command) {
        requireSeller(appUser);
        var existingChart = sellers.findChartMetadata(appUser.id(), chartId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "size_chart_not_found", "Size chart not found."));
        saveChart(appUser, chartId, command, existingChart);
        return findChart(categories(users.findById(appUser.id()).orElseThrow()), chartId);
    }

    @Transactional
    public void archiveCategory(AppUser appUser, UUID chartId) {
        requireSeller(appUser);
        if (sellers.archiveChart(appUser.id(), chartId) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "size_chart_not_found", "Size chart not found.");
        }
    }

    private void saveChart(AppUser appUser, UUID chartId, SaveChartCommand command, ChartMetadata existingChart) {
        var department = normalizeDepartment(command.department());
        var mainCategory = requiredText(command.mainCategory(), "Select a clothing category.");
        if (!FIXED_CATEGORIES.contains(mainCategory) || !Set.of("MEN", "WOMEN").contains(department)
            || ("MEN".equals(department) && "skirts".equals(mainCategory))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "unsupported_category", "Select a fixed category for this department.");
        }
        if (command.sizes() == null || command.sizes().isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "sizes_required", "Add at least one size row.");
        }
        var updating = existingChart != null;
        var productNames = normalizeProductNames(command, existingChart);
        var productDetails = normalizeProductDetails(command.productDetails(), productNames, existingChart);
        var subcategory = command.productNames() == null ? optionalText(command.subcategory())
            : existingChart == null ? null : existingChart.subcategory();
        var primaryKey = requiredText(command.primaryMeasurementKey(), "Select the primary measurement.");
        var keys = new LinkedHashSet<>(command.measurementKeys() == null ? List.of() : command.measurementKeys());
        if (!MEASUREMENT_KEYS.containsAll(keys) || !keys.contains(primaryKey) || !FIT_KEYS.contains(primaryKey)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_measurement_fields", "Select the product's measurements and a primary measurement.");
        }
        var searchTags = normalizeSearchTags(command.searchTags());
        var customLabels = command.customMeasurements() == null ? Map.<String, String>of()
            : validateCustomMeasurementLabels(command.customMeasurements(), List.copyOf(keys));
        var inputUnit = MeasurementUnits.usesInches(command.unit()) ? "in" : "cm";
        var basis = "GARMENT".equalsIgnoreCase(command.measurementBasis()) ? "GARMENT" : "BODY";
        var brandName = requiredText(appUser.profileData().get("businessName"), "Complete your seller profile before adding a size chart.");
        var sourceAccountId = appUser.sourceAccountId() == null
            ? appUser.authUserId().toString()
            : appUser.sourceAccountId();
        var logoUrl = text(appUser.profileData().get("photoURL"));
        var retainedIds = new ArrayList<String>();
        var existingIds = updating
            ? new LinkedHashSet<>(sellers.findCatalogIds(appUser.id(), chartId))
            : Set.<String>of();

        for (int index = 0; index < command.sizes().size(); index++) {
            var size = command.sizes().get(index);
            var sizeValue = requiredText(size.sizeLabel(), "Every row needs a size value.");
            var sizeSystem = optionalText(size.sizeSystem());
            if (sizeSystem != null) sizeSystem = sizeSystem.toUpperCase(Locale.ROOT);
            var sizeLabel = sizeSystem == null ? sizeValue : sizeSystem + " " + sizeValue;
            var measurements = normalizeMeasurements(size.measurements(), inputUnit, keys);
            if (!measurements.containsKey(primaryKey)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "primary_measurement_required",
                    "Size " + sizeLabel + " needs a " + primaryKey + " measurement.");
            }
            var requestedId = text(size.catalogId());
            var catalogId = requestedId != null && existingIds.contains(requestedId)
                ? requestedId
                : "seller_" + UUID.randomUUID().toString().replace("-", "");
            var customValues = normalizeMeasurements(size.measurements(), inputUnit, customLabels.keySet());
            var average = MeasurementUnits.average(measurements);
            var raw = new LinkedHashMap<String, Object>();
            raw.put("brandName", brandName);
            raw.put("productName", productNames.getFirst());
            raw.put("productNames", productNames);
            if (!productDetails.isEmpty()) raw.put("productDetails", productDetails);
            raw.put("searchTags", searchTags);
            raw.put("businessName", brandName);
            raw.put("clothingType", mainCategory);
            raw.put("gender", displayDepartment(department));
            raw.put("category", displayDepartment(department));
            if (subcategory != null) raw.put("subCategory", subcategory);
            raw.put("sizeLabel", sizeLabel);
            raw.put("sizeLabels", sizeLabel);
            raw.put("sizeValue", sizeValue);
            raw.put("sizeSystem", sizeSystem);
            raw.put("sizeKey", size.sizeKey() == null ? BigDecimal.valueOf(index + 1L) : size.sizeKey());
            raw.put("unit", MeasurementUnits.CANONICAL_UNIT);
            raw.put("averagePoint", average);
            raw.put("measurements", measurements);
            raw.put("measurementKeys", List.copyOf(keys));
            raw.put("primaryMeasurementKeys", List.of(primaryKey));
            raw.put("measurementBasis", basis);
            if (!customLabels.isEmpty()) {
                raw.put("customMeasurementLabels", customLabels);
                raw.put("customMeasurementValues", customValues);
            }
            raw.put("sellerUid", sourceAccountId);
            raw.put("sellerRef", "users/" + sourceAccountId);
            raw.put("logoUrl", logoUrl);
            raw.put("isActive", true);

            var persisted = new PersistedSize(
                chartId,
                catalogId,
                brandName,
                brandName,
                displayDepartment(department),
                mainCategory,
                subcategory,
                sizeLabel,
                size.sizeKey() == null ? BigDecimal.valueOf(index + 1L) : size.sizeKey(),
                average,
                raw
            );
            if (requestedId != null && existingIds.contains(requestedId)) {
                if (sellers.updateSize(appUser.id(), persisted) == 0) {
                    throw new ApiException(HttpStatus.NOT_FOUND, "catalog_row_not_found", "A size row could not be updated.");
                }
            } else {
                sellers.insertSize(appUser.id(), persisted);
            }
            retainedIds.add(catalogId);
        }
        if (updating) sellers.deactivateMissingRows(appUser.id(), chartId, retainedIds);
    }

    private List<String> normalizeProductNames(SaveChartCommand command, ChartMetadata existingChart) {
        var names = command.productNames();
        if (names == null) {
            names = new ArrayList<>();
            names.add(requiredText(command.productName(), "Enter at least one product name."));
            if (existingChart != null) {
                // A legacy client edits the first name only.
                var savedNames = stringList(existingChart.rawData().get("productNames"));
                names.addAll(savedNames.stream().skip(1).toList());
            }
        }
        if (names.isEmpty() || names.size() > 12) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_product_names", "Enter between 1 and 12 product names.");
        }
        var unique = new LinkedHashMap<String, String>();
        for (var entry : names) {
            var name = requiredText(entry, "Enter a name for each product.");
            if (name.length() > 160) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_product_names", "Product names can have up to 160 characters.");
            }
            unique.putIfAbsent(normalizeLabelKey(name), name);
        }
        return List.copyOf(unique.values());
    }

    private Map<String, Map<String, String>> normalizeProductDetails(
        Map<String, ProductDetails> supplied,
        List<String> productNames,
        ChartMetadata existingChart
    ) {
        var details = supplied != null ? supplied
            : existingChart == null ? Map.<String, ProductDetails>of()
            : readProductDetails(existingChart.rawData().get("productDetails"));
        var byName = new LinkedHashMap<String, ProductDetails>();
        details.forEach((name, value) -> byName.putIfAbsent(normalizeLabelKey(name), value));
        var normalized = new LinkedHashMap<String, Map<String, String>>();
        for (var name : productNames) {
            var detail = byName.get(normalizeLabelKey(name));
            if (detail == null) continue;
            var links = new LinkedHashMap<String, String>();
            var imageUrl = normalizePublicUrl(detail.imageUrl(), "Photo URL for " + name);
            var productUrl = normalizePublicUrl(detail.productUrl(), "Store URL for " + name);
            if (imageUrl != null) links.put("imageUrl", imageUrl);
            if (productUrl != null) links.put("productUrl", productUrl);
            if (!links.isEmpty()) normalized.put(name, links);
        }
        return normalized;
    }

    private Map<String, ProductDetails> readProductDetails(Object stored) {
        var details = new LinkedHashMap<String, ProductDetails>();
        if (stored instanceof Map<?, ?> byName) {
            byName.forEach((name, value) -> {
                if (name instanceof String productName && value instanceof Map<?, ?> links) {
                    details.put(productName, new ProductDetails(text(links.get("imageUrl")), text(links.get("productUrl"))));
                }
            });
        }
        return details;
    }

    private Map<String, Object> normalizeMeasurements(
        Map<String, Object> input,
        String unit,
        Iterable<String> keys
    ) {
        if (input == null) return Map.of();
        var allowed = new LinkedHashMap<String, Object>();
        keys.forEach(key -> {
            if (input.containsKey(key)) allowed.put(key, input.get(key));
        });
        return MeasurementUnits.toCentimetres(allowed, unit);
    }

    private List<String> normalizeSearchTags(List<String> tags) {
        if (tags == null) return List.of();
        var normalized = new LinkedHashMap<String, String>();
        for (var entry : tags) {
            var tag = optionalText(entry);
            if (tag != null) normalized.putIfAbsent(normalizeLabelKey(tag), tag);
        }
        return List.copyOf(normalized.values());
    }

    private Map<String, String> validateCustomMeasurementLabels(Map<String, String> fields, List<String> standardKeys) {
        var names = new LinkedHashSet<String>();
        standardKeys.forEach(key -> names.add(normalizeLabelKey(key)));
        var labels = new LinkedHashMap<String, String>();
        fields.forEach((key, value) -> {
            var label = requiredText(value, "Enter a name for each custom measurement.");
            if (!names.add(normalizeLabelKey(label))) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "duplicate_measurement", "Measurement names must be unique within the chart.");
            }
            labels.put(key, label);
        });
        return labels;
    }

    private String normalizeLabelKey(String label) {
        return label.toLowerCase(Locale.ROOT).trim().replaceAll("\\s+", " ");
    }

    private Map<String, String> measurementLabels(Map<String, Object> raw, String field) {
        var labels = new LinkedHashMap<String, String>();
        if (raw.get(field) instanceof Map<?, ?> fields) {
            fields.forEach((key, label) -> {
                if (key instanceof String id && label instanceof String name) labels.put(id, name);
            });
        }
        return labels;
    }

    private Map<String, Object> sellerMeasurements(Map<String, Object> raw) {
        var measurements = new LinkedHashMap<>(jsonMaps.asMap(raw.get("measurements")));
        if (raw.get("customMeasurementValues") instanceof Map<?, ?>) {
            measurements.putAll(jsonMaps.asMap(raw.get("customMeasurementValues")));
        }
        return measurements;
    }

    private SizeChartResponse chartResponse(List<SellerRepository.CatalogRow> rows) {
        var first = rows.get(0);
        var firstRaw = first.rawData();
        var measurementKeys = stringList(firstRaw.get("measurementKeys"));
        if (measurementKeys.isEmpty()) {
            measurementKeys = new ArrayList<>(jsonMaps.asMap(firstRaw.get("measurements")).keySet());
        }
        var primaryKeys = stringList(firstRaw.get("primaryMeasurementKeys"));
        if (primaryKeys.isEmpty() && !measurementKeys.isEmpty()) primaryKeys = List.of(measurementKeys.get(0));
        var basis = text(firstRaw.get("measurementBasis"));
        var productNames = stringList(firstRaw.get("productNames"));
        if (productNames.isEmpty()) {
            productNames = List.of(firstText(text(firstRaw.get("productName")), text(firstRaw.get("title")),
                text(firstRaw.get("name")), first.subcategory(), first.customCategory() == null ? null : first.customCategory().name(),
                normalizeCategory(first.mainCategory())));
        }
        return new SizeChartResponse(
            first.chartId(),
            firstText(first.businessName(), first.brandName(), "Brand"),
            normalizeDepartment(firstText(first.department(), first.category(), "UNISEX")),
            first.customCategory() == null ? normalizeCategory(firstText(first.mainCategory(), first.subcategory(), "tops")) : first.mainCategory(),
            productNames.getFirst(),
            productNames,
            stringList(firstRaw.get("searchTags")),
            first.subcategory(),
            MeasurementUnits.CANONICAL_UNIT,
            basis == null ? "BODY" : basis.toUpperCase(Locale.ROOT),
            measurementKeys,
            primaryKeys,
            rows.stream().map(row -> new SizeResponse(
                row.catalogId(),
                firstText(text(row.rawData().get("sizeValue")), row.sizeLabel(), text(row.rawData().get("sizeLabel")), "N/A"),
                text(row.rawData().get("sizeSystem")),
                row.sizeKey(),
                row.averagePoint(),
                sellerMeasurements(row.rawData())
            )).toList(),
            first.customCategory(),
            measurementLabels(firstRaw, first.customCategory() == null ? "customMeasurementLabels" : "measurementDisplayNames"),
            readProductDetails(firstRaw.get("productDetails"))
        );
    }

    private SizeChartResponse findChart(List<SizeChartResponse> charts, UUID chartId) {
        return charts.stream().filter(chart -> chart.id().equals(chartId)).findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "size_chart_not_found", "Size chart not found."));
    }

    private SellerProfile profile(AppUser appUser) {
        var data = appUser.profileData();
        return new SellerProfile(
            firstText(text(data.get("businessName")), text(data.get("brandName")), "Seller brand"),
            firstText(text(data.get("contactName")), text(data.get("displayName")), "Seller"),
            firstText(text(data.get("email")), appUser.authEmail(), ""),
            firstText(text(data.get("phoneNumber")), appUser.phoneNumber(), ""),
            firstText(text(data.get("address")), ""),
            firstText(text(data.get("photoURL")), text(data.get("logoUrl")), ""),
            firstText(text(data.get("websiteUrl")), text(data.get("website")), ""),
            firstText(text(data.get("instagramUrl")), text(data.get("instagram")), ""),
            firstText(text(data.get("facebookUrl")), text(data.get("facebook")), ""),
            firstText(text(data.get("tiktokUrl")), text(data.get("tiktok")), ""),
            appUser.role(),
            appUser.status()
        );
    }

    private void requireSeller(AppUser appUser) {
        if (!"seller".equalsIgnoreCase(appUser.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "seller_access_required", "Seller access is required.");
        }
        if (!"active".equalsIgnoreCase(appUser.status())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "account_inactive", "Your seller account is not active.");
        }
    }

    private String normalizeDepartment(String value) {
        var token = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (token.startsWith("MALE")) token = "MEN";
        if (token.startsWith("FEMALE")) token = "WOMEN";
        if (token.startsWith("CHILD") || token.startsWith("KID")) token = "CHILDREN";
        if (!DEPARTMENTS.contains(token)) token = "UNISEX";
        return token;
    }

    private String normalizeCategory(String value) {
        if (value != null && FIXED_CATEGORIES.contains(value)) return value;
        var token = value == null ? "" : value.toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
        return switch (token) {
            case "trouser", "trousers", "pant", "pants", "jeans" -> "bottoms";
            case "short" -> "shorts";
            case "skirt" -> "skirts";
            case "dress" -> "dresses";
            default -> "tops";
        };
    }

    private String displayDepartment(String department) {
        return switch (department) {
            case "MEN" -> "Men";
            case "WOMEN" -> "Women";
            case "CHILDREN" -> "Children";
            default -> "Unisex";
        };
    }

    private List<String> stringList(Object value) {
        if (!(value instanceof List<?> list)) return List.of();
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }

    private String requiredText(Object value, String message) {
        var text = text(value);
        if (text == null) throw new ApiException(HttpStatus.BAD_REQUEST, "required_field", message);
        return text;
    }

    private String optionalText(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private void putOptional(Map<String, Object> target, String key, Object value) {
        var text = text(value);
        if (text == null) target.remove(key); else target.put(key, text);
    }

    private String normalizePublicUrl(Object value, String label) {
        var candidate = text(value);
        if (candidate == null) return null;
        if (candidate.matches("(?i)^[a-z][a-z0-9+.-]*:.*") && !candidate.matches("(?i)^https?://.*")) {
            throw invalidPublicLink(label);
        }
        if (!candidate.matches("(?i)^https?://.*")) candidate = "https://" + candidate;
        try {
            var uri = new URI(candidate);
            var scheme = uri.getScheme();
            if (("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) && uri.getHost() != null) {
                return uri.toString();
            }
        } catch (URISyntaxException ignored) {
            // Converted to a field-specific validation error below.
        }
        throw invalidPublicLink(label);
    }

    private ApiException invalidPublicLink(String label) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_public_link", label + " must be a valid website link.");
    }

    private String firstText(String... values) {
        for (var value : values) if (value != null && !value.isBlank()) return value.trim();
        return null;
    }

    private String text(Object value) {
        return value instanceof String text && !text.isBlank() ? text.trim() : null;
    }

}
