package com.matchmysize.catalog.api;

import java.util.List;

import com.matchmysize.catalog.application.CatalogService;
import com.matchmysize.identity.application.IdentityService;
import com.matchmysize.shared.api.ApiResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/catalog")
public class CatalogController {
    private final CatalogService catalogService;
    private final IdentityService identities;

    public CatalogController(CatalogService catalogService, IdentityService identities) {
        this.catalogService = catalogService;
        this.identities = identities;
    }

    @GetMapping("/bootstrap")
    ApiResponse<CatalogService.CatalogBootstrap> bootstrap(@AuthenticationPrincipal Jwt jwt) {
        identities.currentUser(jwt);
        return ApiResponse.success(catalogService.bootstrap());
    }

    @GetMapping("/summary")
    ApiResponse<CatalogService.CatalogSummary> summary() {
        return ApiResponse.success(catalogService.summary());
    }

    @GetMapping("/brands")
    ApiResponse<List<CatalogService.PublicBrand>> brands() {
        return ApiResponse.success(catalogService.publicBrands());
    }
}
