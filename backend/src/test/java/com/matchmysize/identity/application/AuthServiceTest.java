package com.matchmysize.identity.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.matchmysize.identity.infrastructure.AppUserRepository;
import com.matchmysize.identity.infrastructure.AppUserRepository.AppUser;
import com.matchmysize.identity.infrastructure.SupabaseAdminClient;
import com.matchmysize.identity.infrastructure.SupabaseAdminClient.SupabaseSession;
import com.matchmysize.identity.infrastructure.SupabaseAdminClient.SupabaseUser;
import com.matchmysize.otp.application.OtpService;
import com.matchmysize.shared.api.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.jwt.Jwt;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
    @Mock private OtpService otpService;
    @Mock private PhoneCredentialService phoneCredentials;
    @Mock private SupabaseAdminClient supabase;
    @Mock private IdentityService identities;
    @Mock private AppUserRepository users;

    @InjectMocks private AuthService authService;

    @Test
    void allowsAnActiveSuperAdminToSignInWithTheExistingAuthAccount() {
        var id = UUID.randomUUID();
        var email = "admin@example.com";
        var account = new AppUser(1L, id, null, email, null, "super_admin", "active", Map.of());
        when(users.findByAuthEmail(email)).thenReturn(Optional.of(account));
        when(supabase.signIn(email, "fixture-password"))
            .thenReturn(new SupabaseSession("access", "refresh", 3600, new SupabaseUser(id, email, null, null)));

        var response = authService.adminLogin(email, "fixture-password");

        assertEquals("super_admin", ((Map<?, ?>) response.get("user")).get("role"));
    }

    @Test
    void deniesAdminSignInForRegularAccounts() {
        var email = "customer@example.com";
        var account = new AppUser(1L, UUID.randomUUID(), null, email, null, "customer", "active", Map.of());
        when(users.findByAuthEmail(email)).thenReturn(Optional.of(account));

        assertEquals("invalid_credentials",
            assertThrows(ApiException.class, () -> authService.adminLogin(email, "fixture-password")).code());
        verifyNoInteractions(supabase);
    }

    @Test
    void rejectsAnExistingSessionWhenTheAccountHasBeenSuspended() {
        var id = UUID.randomUUID();
        var account = new AppUser(1L, id, null, null, null, "customer", "suspended", Map.of());
        when(users.findByAuthUserId(id)).thenReturn(Optional.of(account));
        var jwt = Jwt.withTokenValue("fixture-access-token").header("alg", "ES256").subject(id.toString()).build();

        assertEquals("account_inactive",
            assertThrows(ApiException.class, () -> new IdentityService(users).currentUser(jwt)).code());
    }

    @Test
    void resetsOnlyTheRegisteredAccountAfterConsumingTheVerifiedOtp() {
        var phoneNumber = "+94771234567";
        var authUserId = UUID.randomUUID();
        var otpSessionId = UUID.randomUUID();
        var account = new AppUser(
            1L,
            authUserId,
            null,
            "phone94771234567@phone.whatmysize.app",
            phoneNumber,
            "customer",
            "active",
            Map.of()
        );

        when(phoneCredentials.normalize(phoneNumber)).thenReturn(phoneNumber);
        when(users.findByPhoneNumber(phoneNumber)).thenReturn(Optional.of(account));

        var result = authService.resetPassword(phoneNumber, "new-password", otpSessionId);

        assertEquals(Map.of("updated", true), result);
        verify(otpService).consumeVerified(otpSessionId, phoneNumber, "passwordReset");
        verify(supabase).updatePassword(authUserId, "new-password", phoneNumber);
    }

    @Test
    void sendsResetOtpOnlyForAnExistingAccount() {
        var phoneNumber = "+94771234567";
        var authUserId = UUID.randomUUID();
        var account = new AppUser(1L, authUserId, null, null, phoneNumber, "customer", "active", Map.of());
        var session = new OtpService.OtpSessionResponse(UUID.randomUUID(), "passwordReset", phoneNumber, 1L);

        when(phoneCredentials.normalize(phoneNumber)).thenReturn(phoneNumber);
        when(users.findByPhoneNumber(phoneNumber)).thenReturn(Optional.of(account));
        when(otpService.request(phoneNumber, "passwordReset")).thenReturn(session);

        assertEquals(session, authService.requestPasswordReset(phoneNumber));
        verify(otpService).request(phoneNumber, "passwordReset");
    }
}
