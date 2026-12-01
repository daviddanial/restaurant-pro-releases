package com.telerad.preset;

import com.telerad.audit.AuditService;
import com.telerad.auth.UserPrincipal;
import com.telerad.common.Role;
import com.telerad.study.Study;
import com.telerad.study.StudyRepository;
import com.telerad.tenant.Tenant;
import com.telerad.tenant.TenantRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Card 5.5: own presets follow the user; a hospital's presets come with its studies and only an admin edits them. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class WindowPresetServiceTest {
    @Mock WindowPresetRepository repository;
    @Mock StudyRepository studyRepository;
    @Mock TenantRepository tenantRepository;
    @Mock AuditService auditService;
    @Mock JdbcTemplate jdbc;
    @InjectMocks WindowPresetService service;

    final UUID hospitalA = UUID.randomUUID();
    final UUID hospitalB = UUID.randomUUID();
    final UUID studyOfA = UUID.randomUUID();
    final UUID rad = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        Study s = new Study();
        s.setId(studyOfA);
        s.setTenantId(hospitalA);
        when(studyRepository.findById(studyOfA)).thenReturn(Optional.of(s));
        Tenant a = new Tenant();
        a.setId(hospitalA);
        a.setName("Demo General Hospital");
        when(tenantRepository.findById(hospitalA)).thenReturn(Optional.of(a));
        when(repository.findByScopeAndTenantIdOrderBySortOrderAsc(WindowPreset.Scope.HOSPITAL, hospitalA)).thenReturn(List.of(
                WindowPreset.builder().id(UUID.randomUUID()).scope(WindowPreset.Scope.HOSPITAL).tenantId(hospitalA)
                        .modality("CT").name("Stroke").windowCenter(35).windowWidth(40).shortcutKey(8).updatedAt(Instant.now()).build()));
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any())).thenReturn(0);
    }

    @AfterEach
    void clear() { SecurityContextHolder.clearContext(); }

    private void login(UUID id, Role role, UUID tenant) {
        UserPrincipal p = new UserPrincipal(id, "u@x", "User", role, tenant, null);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(p, null, p.authorities()));
    }

    private static WindowPresetService.PresetInput p(String modality, String name, double c, double w, Integer key) {
        return new WindowPresetService.PresetInput(modality, name, c, w, key);
    }

    @Test
    @SuppressWarnings("unchecked")
    void ownPresetsAreReplacedAndMarkedSaved() {
        login(rad, Role.RADIOLOGIST, null);
        assertThat(service.mine().saved()).isFalse();

        var r = service.replaceMine(List.of(p("ct", " Liver ", 80, 150, 9), p("MR", "Spine", 300, 600, null)));

        assertThat(r.saved()).isTrue();
        assertThat(r.presets()).extracting(WindowPresetService.PresetDto::name).containsExactly("Liver", "Spine");
        assertThat(r.presets().get(0).modality()).isEqualTo("CT");
        verify(repository).deleteUserPresets(WindowPreset.Scope.USER, rad);
        ArgumentCaptor<Iterable<WindowPreset>> rows = ArgumentCaptor.forClass(Iterable.class);
        verify(repository).saveAll(rows.capture());
        List<WindowPreset> saved = new ArrayList<>();
        rows.getValue().forEach(saved::add);
        assertThat(saved).allMatch(w -> w.getScope() == WindowPreset.Scope.USER && rad.equals(w.getUserId()) && w.getTenantId() == null);
        verify(jdbc).update(contains("wl_presets_saved"), eq(rad));
        verify(auditService).record(any(), eq(rad), eq("WL_PRESETS_SAVE"), any(), any(), any(), any());
    }

    @Test
    void aRadiologistSeesTheHospitalOfTheOpenStudy() {
        login(rad, Role.RADIOLOGIST, null);
        var h = service.forStudy(studyOfA);
        assertThat(h.tenantId()).isEqualTo(hospitalA);
        assertThat(h.hospitalName()).isEqualTo("Demo General Hospital");
        assertThat(h.presets()).extracting(WindowPresetService.PresetDto::name).containsExactly("Stroke");
    }

    @Test
    void anotherHospitalsStaffCannotSeeThem() {
        login(UUID.randomUUID(), Role.HOSPITAL_USER, hospitalB);
        assertThatThrownBy(() -> service.forStudy(studyOfA))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        login(UUID.randomUUID(), Role.HOSPITAL_USER, hospitalA);
        assertThat(service.forStudy(studyOfA).presets()).hasSize(1);
    }

    @Test
    void onlyAnAdminEditsAHospitalsPresets() {
        login(rad, Role.RADIOLOGIST, null);
        assertThatThrownBy(() -> service.replaceHospital(hospitalA, List.of(p("CT", "Stroke", 35, 40, 8))))
                .isInstanceOf(ResponseStatusException.class);
        UUID admin = UUID.randomUUID();
        login(admin, Role.ADMIN, null);
        var r = service.replaceHospital(hospitalA, List.of(p("CT", "Stroke", 35, 40, 8), p("CT", "Subdural", 75, 215, null)));
        assertThat(r.presets()).hasSize(2);
        verify(repository).deleteHospitalPresets(WindowPreset.Scope.HOSPITAL, hospitalA);
        verify(auditService).record(eq(hospitalA), eq(admin), eq("WL_PRESETS_HOSPITAL_SAVE"), any(), any(), any(), any());
    }

    @Test
    void theDialogsRulesHoldOnTheServer() {
        assertThatThrownBy(() -> WindowPresetService.validate(List.of(p("CT", "A", 40, 80, 5), p("CT", "B", 50, 90, 5))))
                .hasMessageContaining("Key 5 is used twice");
        assertThatThrownBy(() -> WindowPresetService.validate(List.of(p("CT", "Liver", 40, 80, null), p("CT", "liver", 50, 90, null))))
                .hasMessageContaining("twice");
        assertThat(WindowPresetService.validate(List.of(p("CT", "Liver", 40, 80, 5), p("MR", "Liver", 50, 90, 5)))).hasSize(2);
        assertThatThrownBy(() -> WindowPresetService.validate(List.of(p("CT", "X", 40, 0, null)))).hasMessageContaining("width");
        assertThatThrownBy(() -> WindowPresetService.validate(List.of(p("CT", "X", 40, 80, 1)))).hasMessageContaining("2–9");
        assertThatThrownBy(() -> WindowPresetService.validate(List.of(p("C T", "X", 40, 80, null)))).hasMessageContaining("modality");
    }
}
