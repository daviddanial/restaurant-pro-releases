package com.telerad.annotation;

import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/studies/{studyId}")
@RequiredArgsConstructor
public class StudyAnnotationController {
    private final StudyAnnotationService service;

    @GetMapping("/measurements")
    public List<StudyAnnotationService.MeasurementDto> measurements(@PathVariable UUID studyId) {
        return service.listMeasurements(studyId);
    }

    @PutMapping("/measurements/{measurementId}")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public StudyAnnotationService.MeasurementDto saveMeasurement(@PathVariable UUID studyId,
                                                                 @PathVariable UUID measurementId,
                                                                 @RequestBody StudyAnnotationService.MeasurementRequest request) {
        try {
            return service.upsertMeasurement(studyId, measurementId, request);
        } catch (DataIntegrityViolationException e) {
            // Two saves of the same new measurement at the same moment (two panes showing the same series):
            // both found no row and both inserted; the loser hit the primary key. The row exists now, so the
            // retry is an update instead of an HTTP 500.
            return service.upsertMeasurement(studyId, measurementId, request);
        }
    }

    /** Saves and deletes in one request (one transaction, at most 2000, one audit event). */
    @PostMapping("/measurements/batch")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public StudyAnnotationService.BatchResult batch(@PathVariable UUID studyId,
                                                    @RequestBody StudyAnnotationService.BatchRequest request) {
        return service.batch(studyId, request);
    }

    /** Delete a group of copies (?groupId=) or every measurement of a series (?seriesInstanceUid=). */
    @DeleteMapping("/measurements")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public java.util.Map<String, Object> deleteWhere(@PathVariable UUID studyId,
                                                     @RequestParam(required = false) String groupId,
                                                     @RequestParam(required = false) String seriesInstanceUid) {
        return service.deleteWhere(studyId, groupId, seriesInstanceUid);
    }

    @DeleteMapping("/measurements/{measurementId}")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public ResponseEntity<Void> deleteMeasurement(@PathVariable UUID studyId, @PathVariable UUID measurementId) {
        service.deleteMeasurement(studyId, measurementId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/key-images")
    public List<StudyAnnotationService.KeyImageDto> keyImages(@PathVariable UUID studyId) {
        return service.listKeyImages(studyId);
    }

    @PostMapping("/key-images")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public StudyAnnotationService.KeyImageDto addKeyImage(@PathVariable UUID studyId,
                                                          @RequestBody StudyAnnotationService.KeyImageRequest request) {
        return service.addKeyImage(studyId, request);
    }

    @DeleteMapping("/key-images/{keyImageId}")
    @PreAuthorize("hasAnyRole('RADIOLOGIST','ADMIN')")
    public ResponseEntity<Void> deleteKeyImage(@PathVariable UUID studyId, @PathVariable UUID keyImageId) {
        service.deleteKeyImage(studyId, keyImageId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/key-images/{keyImageId}/image")
    public ResponseEntity<byte[]> keyImage(@PathVariable UUID studyId, @PathVariable UUID keyImageId) {
        StudyAnnotationService.ReportImage img = service.keyImageSnapshot(studyId, keyImageId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(img.contentType()))
                .cacheControl(CacheControl.noStore())
                .body(img.jpeg());
    }
}
