package com.matchmysize.seller.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import com.matchmysize.identity.infrastructure.AppUserRepository;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.seller.infrastructure.SellerRepository;
import com.matchmysize.seller.infrastructure.SellerRepository.CatalogRow;
import com.matchmysize.seller.infrastructure.SellerRepository.ChartMetadata;
import com.matchmysize.seller.infrastructure.SellerRepository.PersistedSize;
import com.matchmysize.shared.api.ApiException;
import com.matchmysize.shared.config.JsonMaps;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class SellerServiceTest {
    @Mock private SellerRepository repository;
    @Mock private AppUserRepository users;
    @Mock private JsonMaps jsonMaps;
    @InjectMocks private SellerService service;

    @Test
    void storesProductNamesAndCustomMeasurementsOnOneChart() {
        var seller = seller();
        var stored = new AtomicReference<PersistedSize>();
        var armhole = "custom_0123456789abcdef0123456789abcdef";
        when(users.findById(seller.id())).thenReturn(Optional.of(seller));
        when(jsonMaps.asMap(any())).thenAnswer(invocation -> invocation.getArgument(0));
        org.mockito.Mockito.doAnswer(invocation -> {
            stored.set(invocation.getArgument(1));
            return null;
        }).when(repository).insertSize(eq(seller.id()), any(PersistedSize.class));
        when(repository.findActiveCatalog(seller.id())).thenAnswer(invocation -> {
            var row = stored.get();
            return List.of(new CatalogRow(
                row.chartId(), row.catalogId(), row.brandName(), row.businessName(), row.department(),
                row.department(), row.mainCategory(), row.subcategory(), row.sizeLabel(), row.sizeKey(),
                "cm", row.averagePoint(), row.rawData(), null
            ));
        });

        var result = service.createCategory(seller, new SellerService.SaveChartCommand(
            "MEN", "tops", null, List.of(" Oxford shirt ", "Linen shirt", "OXFORD SHIRT"),
            List.of("Office", "office", " Linen "), List.of("neck"), "neck", null, "in", "BODY",
            List.of(new SellerService.SizeInput(null, "M", null, BigDecimal.ONE, Map.of("neck", "16.5", armhole, "10"))),
            Map.of(armhole, "Armhole"),
            Map.of("Oxford shirt", new SellerService.ProductDetails("https://testbrand.example/oxford.jpg", null))
        ));

        var captured = ArgumentCaptor.forClass(PersistedSize.class);
        verify(repository).insertSize(eq(seller.id()), captured.capture());
        var storedMeasurements = (Map<?, ?>) captured.getValue().rawData().get("measurements");
        assertThat(storedMeasurements.get("neck")).isEqualTo(new BigDecimal("41.91"));
        assertThat(captured.getValue().rawData().get("unit")).isEqualTo("cm");
        assertThat(captured.getValue().sizeLabel()).isEqualTo("M");
        assertThat(result.sizes().get(0).sizeLabel()).isEqualTo("M");
        assertThat(storedMeasurements.containsKey(armhole)).isFalse();
        assertThat(result.customMeasurements()).containsEntry(armhole, "Armhole");
        assertThat(result.productName()).isEqualTo("Oxford shirt");
        assertThat(result.productNames()).containsExactly("Oxford shirt", "Linen shirt");
        assertThat(result.productDetails()).containsExactlyEntriesOf(Map.of(
            "Oxford shirt", new SellerService.ProductDetails("https://testbrand.example/oxford.jpg", null)
        ));
        assertThat(result.searchTags()).containsExactly("Office", "Linen");
        assertThat(captured.getValue().rawData()).containsEntry("productName", "Oxford shirt")
            .containsEntry("productNames", List.of("Oxford shirt", "Linen shirt"))
            .doesNotContainKey("subCategory")
            .containsEntry("searchTags", List.of("Office", "Linen"));
        assertThat(result.sizes().getFirst().measurements()).containsEntry(armhole, new BigDecimal("25.4"));
        assertThat(result.sizes().get(0).sizeSystem()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"UK", "US", "EU", "CUSTOM"})
    void preservesSizeSystemForCustomersAndRoundTripsSellerEdits(String system) {
        var seller = seller();
        var stored = new AtomicReference<PersistedSize>();
        when(users.findById(seller.id())).thenReturn(Optional.of(seller));
        when(jsonMaps.asMap(any())).thenAnswer(invocation -> invocation.getArgument(0));
        org.mockito.Mockito.doAnswer(invocation -> {
            stored.set(invocation.getArgument(1));
            return null;
        }).when(repository).insertSize(eq(seller.id()), any(PersistedSize.class));
        when(repository.findActiveCatalog(seller.id())).thenAnswer(invocation -> {
            var row = stored.get();
            return List.of(new CatalogRow(
                row.chartId(), row.catalogId(), row.brandName(), row.businessName(), row.department(),
                row.department(), row.mainCategory(), row.subcategory(), row.sizeLabel(), row.sizeKey(),
                "cm", row.averagePoint(), row.rawData(), null
            ));
        });

        var created = service.createCategory(seller, new SellerService.SaveChartCommand(
            "WOMEN", "dresses", "Midi dress", null, List.of(), List.of("bust"), "bust", "Legacy line", "cm", "BODY",
            List.of(new SellerService.SizeInput(null, " 10 ", " " + system.toLowerCase(java.util.Locale.ROOT) + " ", BigDecimal.ONE, Map.of("bust", 90))),
            null, null
        ));

        assertThat(stored.get().sizeLabel()).isEqualTo(system + " 10");
        assertThat(stored.get().rawData()).containsEntry("sizeLabel", system + " 10").containsEntry("sizeLabels", system + " 10");
        assertThat(created.sizes().get(0).sizeLabel()).isEqualTo("10");
        assertThat(created.sizes().get(0).sizeSystem()).isEqualTo(system);

        var catalogId = created.sizes().get(0).catalogId();
        when(repository.findChartMetadata(seller.id(), created.id())).thenAnswer(invocation ->
            Optional.of(new ChartMetadata(stored.get().subcategory(), stored.get().rawData())));
        when(repository.findCatalogIds(seller.id(), created.id())).thenReturn(List.of(catalogId));
        when(repository.updateSize(eq(seller.id()), any(PersistedSize.class))).thenAnswer(invocation -> {
            stored.set(invocation.getArgument(1));
            return 1;
        });
        var savedSize = created.sizes().get(0);
        var edited = service.updateCategory(seller, created.id(), new SellerService.SaveChartCommand(
            "WOMEN", "dresses", null, List.of("Midi dress", "Weekend dress"),
            List.of(), List.of("bust"), "bust", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(catalogId, savedSize.sizeLabel(), savedSize.sizeSystem(), BigDecimal.ONE, Map.of("bust", 92))),
            null, Map.of("weekend dress", new SellerService.ProductDetails(null, "testbrand.example/weekend-dress"))
        ));

        assertThat(stored.get().sizeLabel()).isEqualTo(system + " 10");
        assertThat(edited.sizes().get(0).catalogId()).isEqualTo(catalogId);
        assertThat(edited.sizes().get(0).sizeLabel()).isEqualTo("10");
        assertThat(edited.sizes().get(0).sizeSystem()).isEqualTo(system);
        assertThat(edited.productNames()).containsExactly("Midi dress", "Weekend dress");
        assertThat(stored.get().subcategory()).isEqualTo("Legacy line");

        var withoutSystem = service.updateCategory(seller, created.id(), new SellerService.SaveChartCommand(
            "WOMEN", "dresses", "Updated midi dress", null, List.of(), List.of("bust"), "bust", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(catalogId, "M", " ", BigDecimal.ONE, Map.of("bust", 92))),
            null, null
        ));
        assertThat(stored.get().sizeLabel()).isEqualTo("M");
        assertThat(stored.get().rawData()).containsEntry("sizeLabels", "M");
        assertThat(withoutSystem.sizes().get(0).sizeSystem()).isNull();
        assertThat(withoutSystem.productNames()).containsExactly("Updated midi dress", "Weekend dress");
        assertThat(withoutSystem.productDetails()).containsExactlyEntriesOf(Map.of(
            "Weekend dress", new SellerService.ProductDetails(null, "https://testbrand.example/weekend-dress")
        ));
    }

    @ParameterizedTest
    @ValueSource(strings = {"skirts", "custom:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"})
    void rejectsUnavailableMensCategories(String category) {
        assertThatThrownBy(() -> service.createCategory(seller(), new SellerService.SaveChartCommand(
            "MEN", category, null, List.of("Product"), List.of(), List.of("waist"), "waist", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(null, "M", null, BigDecimal.ONE, Map.of("waist", 86))), null, null
        ))).isInstanceOf(ApiException.class).hasMessage("Select a fixed category for this department.");
        verifyNoInteractions(repository);
    }

    @Test
    void rejectsCustomerAccessToSellerData() {
        var customer = new AppUser(9L, UUID.randomUUID(), null, null, "+94770000000", "customer", "active", Map.of());
        assertThatThrownBy(() -> service.dashboard(customer))
            .isInstanceOf(ApiException.class)
            .hasMessage("Seller access is required.");
    }

    @Test
    void normalizesSellerPublicLinksBeforeSavingProfile() {
        var seller = seller();
        when(jsonMaps.copy(seller.profileData())).thenReturn(new LinkedHashMap<>(seller.profileData()));
        when(users.updateSellerProfile(eq(seller.id()), any())).thenAnswer(invocation -> new AppUser(
            seller.id(), seller.authUserId(), seller.sourceAccountId(), seller.authEmail(), seller.phoneNumber(),
            seller.role(), seller.status(), invocation.getArgument(1)
        ));

        var updated = service.updateProfile(seller, Map.of(
            "businessName", "Test Brand",
            "contactName", "Seller",
            "email", "seller@example.com",
            "phoneNumber", "+94771234567",
            "address", "Colombo",
            "photoUrl", "",
            "websiteUrl", "testbrand.example/shop",
            "instagramUrl", "https://instagram.com/testbrand",
            "facebookUrl", "",
            "tiktokUrl", ""
        ));

        assertThat(updated.websiteUrl()).isEqualTo("https://testbrand.example/shop");
        assertThat(updated.instagramUrl()).isEqualTo("https://instagram.com/testbrand");
    }

    @Test
    void rejectsNonHttpSellerPublicLinks() {
        var seller = seller();
        when(jsonMaps.copy(seller.profileData())).thenReturn(new LinkedHashMap<>(seller.profileData()));

        assertThatThrownBy(() -> service.updateProfile(seller, Map.of(
            "businessName", "Test Brand",
            "contactName", "Seller",
            "websiteUrl", "javascript:alert(1)"
        )))
            .isInstanceOf(ApiException.class)
            .hasMessage("Website must be a valid website link.");
    }

    private AppUser seller() {
        return new AppUser(
            7L,
            UUID.randomUUID(),
            "legacy-seller-id",
            "seller@example.com",
            "+94771234567",
            "seller",
            "active",
            Map.of("businessName", "Test Brand", "contactName", "Seller")
        );
    }
}
