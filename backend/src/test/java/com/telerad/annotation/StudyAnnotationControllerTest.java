package com.telerad.annotation;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Two first saves of one measurement at the same moment (Bug 02): the loser is retried as an update. */
class StudyAnnotationControllerTest {
    final StudyAnnotationService service = mock(StudyAnnotationService.class);
    final StudyAnnotationController controller = new StudyAnnotationController(service);
    final UUID studyId = UUID.randomUUID();
    final UUID measurementId = UUID.randomUUID();
    final StudyAnnotationService.MeasurementRequest req = new StudyAnnotationService.MeasurementRequest(
            "1.2.3", "1.2.3.4", 1, "Length", "{}", "Length 10.0 mm", "AX, image 1");

    @Test
    void concurrentFirstSaveIsRetriedAsUpdate() {
        StudyAnnotationService.MeasurementDto dto = mock(StudyAnnotationService.MeasurementDto.class);
        when(service.upsertMeasurement(eq(studyId), eq(measurementId), any()))
                .thenThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"))
                .thenReturn(dto);

        assertThat(controller.saveMeasurement(studyId, measurementId, req)).isSameAs(dto);
        verify(service, times(2)).upsertMeasurement(studyId, measurementId, req);
    }

    @Test
    void secondFailureIsNotHidden() {
        when(service.upsertMeasurement(eq(studyId), eq(measurementId), any()))
                .thenThrow(new DataIntegrityViolationException("first"))
                .thenThrow(new DataIntegrityViolationException("second"));

        assertThatThrownBy(() -> controller.saveMeasurement(studyId, measurementId, req))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessage("second");
        verify(service, times(2)).upsertMeasurement(studyId, measurementId, req);
    }
}
