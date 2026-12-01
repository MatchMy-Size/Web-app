package com.matchmysize.seller.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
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
import com.matchmysize.seller.infrastructure.SellerRepository.ChartCategory;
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
    void storesCustomMeasurementsInCentimetresAndReturnsThemOnlyWithTheSellerChart() {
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
            "MEN", "shirt", null, "in", "BODY",
            List.of(new SellerService.SizeInput(null, "M", null, BigDecimal.ONE, Map.of("neck", "16.5", armhole, "10"))),
            null, null, null, Map.of(armhole, "Armhole")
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
            "WOMEN", "dress", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(null, " 10 ", " " + system.toLowerCase(java.util.Locale.ROOT) + " ", BigDecimal.ONE, Map.of("bust", 90))),
            null, null, null, null
        ));

        assertThat(stored.get().sizeLabel()).isEqualTo(system + " 10");
        assertThat(stored.get().rawData()).containsEntry("sizeLabel", system + " 10").containsEntry("sizeLabels", system + " 10");
        assertThat(created.sizes().get(0).sizeLabel()).isEqualTo("10");
        assertThat(created.sizes().get(0).sizeSystem()).isEqualTo(system);

        var catalogId = created.sizes().get(0).catalogId();
        when(repository.ownsChart(seller.id(), created.id())).thenReturn(true);
        when(repository.findCatalogIds(seller.id(), created.id())).thenReturn(List.of(catalogId));
        when(repository.updateSize(eq(seller.id()), any(PersistedSize.class))).thenAnswer(invocation -> {
            stored.set(invocation.getArgument(1));
            return 1;
        });
        var savedSize = created.sizes().get(0);
        var edited = service.updateCategory(seller, created.id(), new SellerService.SaveChartCommand(
            "WOMEN", "dress", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(catalogId, savedSize.sizeLabel(), savedSize.sizeSystem(), BigDecimal.ONE, Map.of("bust", 92))),
            null, null, null, null
        ));

        assertThat(stored.get().sizeLabel()).isEqualTo(system + " 10");
        assertThat(edited.sizes().get(0).catalogId()).isEqualTo(catalogId);
        assertThat(edited.sizes().get(0).sizeLabel()).isEqualTo("10");
        assertThat(edited.sizes().get(0).sizeSystem()).isEqualTo(system);

        var withoutSystem = service.updateCategory(seller, created.id(), new SellerService.SaveChartCommand(
            "WOMEN", "dress", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(catalogId, "M", " ", BigDecimal.ONE, Map.of("bust", 92))),
            null, null, null, null
        ));
        assertThat(stored.get().sizeLabel()).isEqualTo("M");
        assertThat(stored.get().rawData()).containsEntry("sizeLabels", "M");
        assertThat(withoutSystem.sizes().get(0).sizeSystem()).isNull();
    }

    @Test
    void createsPrivateCategoryAndKeepsItsNameOutOfCustomerCatalogData() {
        var seller = seller();
        var category = new AtomicReference<ChartCategory>();
        var stored = new AtomicReference<PersistedSize>();
        when(repository.insertChartCategory(eq(seller.id()), any())).thenAnswer(invocation -> {
            category.set(invocation.getArgument(1));
            return true;
        });
        org.mockito.Mockito.doAnswer(invocation -> {
            stored.set(invocation.getArgument(1));
            return null;
        }).when(repository).insertSize(eq(seller.id()), any(PersistedSize.class));
        when(users.findById(seller.id())).thenReturn(Optional.of(seller));
        when(jsonMaps.asMap(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.findActiveCatalog(seller.id())).thenAnswer(invocation -> {
            var row = stored.get();
            return List.of(new CatalogRow(
                row.chartId(), row.catalogId(), row.brandName(), row.businessName(), row.department(),
                row.department(), row.mainCategory(), row.subcategory(), row.sizeLabel(), row.sizeKey(),
                "cm", row.averagePoint(), row.rawData(), category.get()
            ));
        });

        var result = service.createCategory(seller, new SellerService.SaveChartCommand(
            "MEN", null, "Relaxed", "cm", "BODY",
            List.of(new SellerService.SizeInput(null, "M", null, BigDecimal.ONE, Map.of("chest", 96, "length", 65))),
            null, "  Oversized  tees ", "Polo shirt", Map.of("chest", "Chest")
        ));

        assertThat(result.customCategory().name()).isEqualTo("Oversized tees");
        assertThat(stored.get().customCategoryId()).isEqualTo(result.customCategory().id());
        assertThat(stored.get().rawData())
            .containsEntry("clothingType", "custom:" + result.customCategory().id())
            .containsEntry("garmentName", "Polo shirt")
            .containsEntry("primaryMeasurementKeys", List.of("chest"))
            .doesNotContainValue("Oversized tees");
        assertThat(result.sizes().getFirst().measurements()).containsOnlyKeys("chest");
    }

    @Test
    void cannotAttachAnotherSellersCategory() {
        var seller = seller();
        var categoryId = UUID.randomUUID();
        when(repository.findChartCategory(seller.id(), categoryId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createCategory(seller, new SellerService.SaveChartCommand(
            "MEN", "tshirt", null, "cm", "BODY",
            List.of(new SellerService.SizeInput(null, "M", null, BigDecimal.ONE, Map.of("chest", 96))),
            categoryId, null, null, null
        ))).isInstanceOf(ApiException.class).hasMessage("Clothing category not found.");

        verify(repository).findChartCategory(seller.id(), categoryId);
        verifyNoMoreInteractions(repository);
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
