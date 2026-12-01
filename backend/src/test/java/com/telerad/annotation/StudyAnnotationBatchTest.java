package com.telerad.annotation;

import com.telerad.audit.AuditService;
import com.telerad.auth.UserAccountRepository;
import com.telerad.auth.UserPrincipal;
import com.telerad.common.Role;
import com.telerad.storage.ObjectStorageService;
import com.telerad.study.Study;
import com.telerad.study.StudyRepository;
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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Card "Backend: measurement groups, batch save/delete": one request for 239 copies, same rules as one at a time. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudyAnnotationBatchTest {
    @Mock StudyMeasurementRepository measurementRepository;
    @Mock StudyKeyImageRepository keyImageRepository;
    @Mock StudyRepository studyRepository;
    @Mock UserAccountRepository userRepository;
    @Mock ObjectStorageService storage;
    @Mock AuditService auditService;
    @InjectMocks StudyAnnotationService service;

    final UUID tenant = UUID.randomUUID();
    final UUID studyId = UUID.randomUUID();
    final UUID radA = UUID.randomUUID();
    final UUID radB = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        Study study = new Study();
        study.setId(studyId);
        study.setTenantId(tenant);
        when(studyRepository.findById(studyId)).thenReturn(Optional.of(study));
        when(userRepository.findAllById(any())).thenReturn(List.of());
        when(measurementRepository.findAllById(any())).thenReturn(List.of());
    }

    @AfterEach
    void clear() { SecurityContextHolder.clearContext(); }

    private void login(UUID id, Role role) {
        UserPrincipal p = new UserPrincipal(id, "u@x", "User", role, null, null);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(p, null, p.authorities()));
    }

    private static StudyAnnotationService.BatchUpsert copy(UUID id, int image, String group) {
        return new StudyAnnotationService.BatchUpsert(id, "1.2.3", "1.2.3." + image, 1, "Length",
                "{\"metadata\":{\"groupId\":\"" + group + "\"}}", "Length 23.4 mm", "Axial, image " + image, null);
    }

    private static StudyMeasurement row(UUID id, UUID author, String group) {
        return StudyMeasurement.builder().id(id).studyId(UUID.randomUUID()).tenantId(UUID.randomUUID()).seriesInstanceUid("1.2.3")
                .sopInstanceUid("1.2.3.4").frameNumber(1).toolName("Length").dataJson("{}").groupId(group)
                .createdBy(author).createdAt(Instant.now()).updatedAt(Instant.now()).build();
    }

    @Test
    @SuppressWarnings("unchecked")
    void twoHundredThirtyNineCopiesInOneRequestWithOneAuditEvent() {
        login(radA, Role.RADIOLOGIST);
        String group = UUID.randomUUID().toString();
        List<StudyAnnotationService.BatchUpsert> copies = IntStream.range(0, 239).mapToObj(i -> copy(UUID.randomUUID(), i, group)).toList();

        var result = service.batch(studyId, new StudyAnnotationService.BatchRequest(copies, List.of()));

        assertThat(result.saved()).hasSize(239).allMatch(d -> group.equals(d.groupId()) && d.mine());
        ArgumentCaptor<Iterable<StudyMeasurement>> saved = ArgumentCaptor.forClass(Iterable.class);
        verify(measurementRepository).saveAll(saved.capture());
        List<StudyMeasurement> rows = new ArrayList<>();
        saved.getValue().forEach(rows::add);
        assertThat(rows).hasSize(239).allMatch(m -> m.getStudyId().equals(studyId) && m.getTenantId().equals(tenant) && group.equals(m.getGroupId()));
        verify(measurementRepository, never()).save(any());
        verify(auditService, times(1)).record(eq(tenant), eq(radA), eq("MEASUREMENT_BATCH"), any(), eq(group),
                argThat(s -> s.contains("added=239") && s.contains("deleted=0")), any());
    }

    @Test
    void deletesInTheSameBatchFollowTheAuthorRule() {
        login(radA, Role.RADIOLOGIST);
        UUID mine = UUID.randomUUID();
        UUID theirs = UUID.randomUUID();
        StudyMeasurement a = row(mine, radA, "g");
        a.setStudyId(studyId);
        StudyMeasurement b = row(theirs, radB, "g");
        b.setStudyId(studyId);
        when(measurementRepository.findAllById(any())).thenReturn(List.of(a));
        assertThat(service.batch(studyId, new StudyAnnotationService.BatchRequest(List.of(), List.of(mine, UUID.randomUUID()))).deleted()).isEqualTo(1);

        when(measurementRepository.findAllById(any())).thenReturn(List.of(b));
        assertThatThrownBy(() -> service.batch(studyId, new StudyAnnotationService.BatchRequest(List.of(), List.of(theirs))))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void limitsAndContradictionsAreRefused() {
        login(radA, Role.RADIOLOGIST);
        List<UUID> tooMany = IntStream.range(0, StudyAnnotationService.MAX_BATCH + 1).mapToObj(i -> UUID.randomUUID()).toList();
        assertThatThrownBy(() -> service.batch(studyId, new StudyAnnotationService.BatchRequest(List.of(), tooMany)))
                .hasMessageContaining("At most 2000");
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> service.batch(studyId, new StudyAnnotationService.BatchRequest(List.of(copy(id, 1, "g")), List.of(id))))
                .hasMessageContaining("both saved and deleted");
        login(UUID.randomUUID(), Role.HOSPITAL_USER);
        assertThatThrownBy(() -> service.batch(studyId, new StudyAnnotationService.BatchRequest(List.of(copy(UUID.randomUUID(), 1, "g")), List.of())))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void groupDeleteRemovesTheCallersCopiesAndKeepsOthers() {
        login(radA, Role.RADIOLOGIST);
        when(measurementRepository.findByStudyIdAndGroupId(studyId, "g1"))
                .thenReturn(List.of(row(UUID.randomUUID(), radA, "g1"), row(UUID.randomUUID(), radA, "g1"), row(UUID.randomUUID(), radB, "g1")));
        var r = service.deleteWhere(studyId, "g1", null);
        assertThat(r).containsEntry("deleted", 2).containsEntry("keptOthers", 1);
        verify(auditService, times(1)).record(eq(tenant), eq(radA), eq("MEASUREMENT_BATCH_DELETE"), any(), eq("g1"), any(), any());
        assertThatThrownBy(() -> service.deleteWhere(studyId, null, null)).hasMessageContaining("either groupId or seriesInstanceUid");
    }

    @Test
    void groupIsTakenFromTheDataWhenAnOlderViewerDoesNotSendIt() {
        var req = new StudyAnnotationService.MeasurementRequest("1.2.3", "1.2.3.4", 1, "Length",
                "{\"metadata\":{\"toolName\":\"Length\",\"groupId\":\"5d1c-ab\"}}", null, null);
        assertThat(StudyAnnotationService.groupOf(req)).isEqualTo("5d1c-ab");
        assertThat(StudyAnnotationService.groupOf(new StudyAnnotationService.MeasurementRequest("1", "2", 1, "Length", "{}", null, null))).isNull();
    }
}
