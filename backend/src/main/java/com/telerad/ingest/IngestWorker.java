package com.telerad.ingest;

import com.telerad.common.StudySource;
import com.telerad.common.StudyStatus;
import com.telerad.notify.NotificationService;
import com.telerad.notify.SlaService;
import com.telerad.storage.GzipVariantService;
import com.telerad.storage.ObjectStorageService;
import com.telerad.study.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;
import org.dcm4che3.data.UID;
import org.dcm4che3.io.DicomInputStream;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.io.ByteArrayInputStream;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class IngestWorker {
    private final ObjectStorageService storage;
    private final StudyRepository studyRepository;
    private final SeriesRepository seriesRepository;
    private final InstanceRepository instanceRepository;
    private final PatientRepository patientRepository;
    private final SlaService slaService;
    private final NotificationService notificationService;
    private final IngestLocks ingestLocks;
    private final GzipVariantService gzipVariantService;
    private final com.telerad.order.OrderService orderService;

    @RabbitListener(queues = "${telerad.rabbit.ingest-queue}")
    @Transactional
    public void handle(StudyIngestMessage message) {
        log.info("Ingesting object {} for tenant {}", message.storageKey(), message.tenantId());
        try {
            byte[] bytes = storage.getBytes(message.storageKey());
            Attributes attrs;
            String tsuid;
            try (DicomInputStream dis = new DicomInputStream(new ByteArrayInputStream(bytes))) {
                tsuid = GzipVariantService.fileTransferSyntax(dis);
                attrs = dis.readDataset(-1, -1);
            }
            upsertFromDataset(message.tenantId(), message.storageKey(), attrs, tsuid, resolveSource(message.source()));
            Optional<Instance> stored = instanceRepository.findBySopInstanceUid(attrs.getString(Tag.SOPInstanceUID));
            if (stored.isPresent() && !stored.get().isEncodingsChecked()) {
                GzipVariantService.Result variant = gzipVariantService.createVariant(message.storageKey(), bytes);
                Instance inst = stored.get();
                inst.setTransferSyntaxUid(variant.transferSyntaxUid());
                inst.setGzipStorageKey(variant.gzipStorageKey());
                inst.setEncodingsChecked(true);
                instanceRepository.save(inst);
            }
        } catch (Exception e) {
            log.error("Failed to ingest {}: {}", message.storageKey(), e.getMessage(), e);
            throw new RuntimeException(e);
        }
    }

    private static StudySource resolveSource(String raw) {
        if (raw == null) return StudySource.UPLOAD;
        return switch (raw.toUpperCase()) {
            case "CSTORE" -> StudySource.CSTORE;
            case "GATEWAY" -> StudySource.GATEWAY;
            default -> StudySource.UPLOAD;
        };
    }

    @Transactional
    public Study upsertFromDataset(UUID tenantId, String storageKey, Attributes attrs, StudySource source) {
        return upsertFromDataset(tenantId, storageKey, attrs,
                attrs.getString(Tag.TransferSyntaxUID, UID.ExplicitVRLittleEndian), source);
    }

    /**
     * @param transferSyntaxUid from the file meta information; the dataset itself never carries it
     */
    @Transactional
    public Study upsertFromDataset(UUID tenantId, String storageKey, Attributes attrs, String transferSyntaxUid,
                                   StudySource source) {
        String studyUid = attrs.getString(Tag.StudyInstanceUID);
        String seriesUid = attrs.getString(Tag.SeriesInstanceUID);
        String sopUid = attrs.getString(Tag.SOPInstanceUID);
        if (studyUid == null || seriesUid == null || sopUid == null) {
            throw new IllegalArgumentException("Missing required DICOM UIDs");
        }
        // A study belongs to one patient, so this also serialises study and series creation.
        ingestLocks.lockPatient(tenantId, Optional.ofNullable(attrs.getString(Tag.PatientID)).orElse("UNKNOWN"));

        Optional<Instance> existing = instanceRepository.findBySopInstanceUid(sopUid);
        if (existing.isPresent()) {
            Instance inst = existing.get();
            // An index-only update (no file) must not drop an existing cloud copy.
            if (storageKey != null) inst.setStorageKey(storageKey);
            if (transferSyntaxUid != null) inst.setTransferSyntaxUid(transferSyntaxUid);
            // Backfill plane tags on re-upload so sync scroll works for older studies.
            String ipp = encodeDoubles(attrs, Tag.ImagePositionPatient, 3);
            String iop = encodeDoubles(attrs, Tag.ImageOrientationPatient, 6);
            if (ipp != null) inst.setImagePositionPatient(ipp);
            if (iop != null) inst.setImageOrientationPatient(iop);
            ImageTags.apply(inst, attrs);
            ImageTags.apply(inst.getSeries(), attrs);
            instanceRepository.save(inst);
            Study study = inst.getSeries().getStudy();
            // Never backwards: a re-sent image does not move a study that is being read.
            if ((study.getStatus() == StudyStatus.RECEIVED || study.getStatus() == StudyStatus.READY)
                    && orderService.readyAllowed(study)) {
                markReady(study);
            }
            return study;
        }

        Patient patient = upsertPatient(tenantId, attrs);

        Optional<Study> found = studyRepository.findByTenantIdAndStudyInstanceUid(tenantId, studyUid);
        boolean newStudy = found.isEmpty();
        Study study = found
                .orElseGet(() -> Study.builder()
                        .tenantId(tenantId)
                        .studyInstanceUid(studyUid)
                        .source(source)
                        .status(StudyStatus.RECEIVED)
                        .build());

        if (study.getStatus() == StudyStatus.REPORTED || study.getStatus() == StudyStatus.DELIVERED) {
            // do not regress; still store instance under existing study
            log.warn("Study {} already reported; adding instance without status change", studyUid);
        }

        // Linked to an order: the order's patient and accession stay, whatever later images say.
        boolean linked = study.getMatchState() == com.telerad.order.MatchState.LINKED;
        if (!linked) {
            study.setPatientId(patient.getId());
            study.setAccessionNumber(attrs.getString(Tag.AccessionNumber));
        }
        String description = attrs.getString(Tag.StudyDescription);
        if (!linked || description != null) study.setStudyDescription(description);
        String modality = attrs.getString(Tag.Modality);
        if (modality != null) study.setModality(modality);
        study.setStudyDate(parseDate(attrs.getString(Tag.StudyDate)));
        final Study savedStudy = studyRepository.save(study);

        Series series = seriesRepository.findByStudyIdAndSeriesInstanceUid(savedStudy.getId(), seriesUid)
                .orElseGet(() -> Series.builder()
                        .study(savedStudy)
                        .seriesInstanceUid(seriesUid)
                        .build());
        series.setModality(modality);
        series.setSeriesNumber(attrs.getInt(Tag.SeriesNumber, 0) == 0 ? null : attrs.getInt(Tag.SeriesNumber, 0));
        series.setSeriesDescription(attrs.getString(Tag.SeriesDescription));
        ImageTags.apply(series, attrs);
        series = seriesRepository.save(series);

        Instance instance = Instance.builder()
                .series(series)
                .sopInstanceUid(sopUid)
                .sopClassUid(attrs.getString(Tag.SOPClassUID))
                .instanceNumber(attrs.getInt(Tag.InstanceNumber, 0) == 0 ? null : attrs.getInt(Tag.InstanceNumber, 0))
                .rows(attrs.getInt(Tag.Rows, 0) == 0 ? null : attrs.getInt(Tag.Rows, 0))
                .columns(attrs.getInt(Tag.Columns, 0) == 0 ? null : attrs.getInt(Tag.Columns, 0))
                .numberOfFrames(Math.max(1, attrs.getInt(Tag.NumberOfFrames, 1)))
                .cineRate(readPositiveDouble(attrs, Tag.CineRate, Tag.RecommendedDisplayFrameRate))
                .frameTime(readPositiveDouble(attrs, Tag.FrameTime))
                .imagePositionPatient(encodeDoubles(attrs, Tag.ImagePositionPatient, 3))
                .imageOrientationPatient(encodeDoubles(attrs, Tag.ImageOrientationPatient, 6))
                .storageKey(storageKey)
                .transferSyntaxUid(transferSyntaxUid != null ? transferSyntaxUid : UID.ExplicitVRLittleEndian)
                .build();
        ImageTags.apply(instance, attrs);
        instanceRepository.save(instance);

        series.setInstanceCount(series.getInstanceCount() + 1);
        seriesRepository.save(series);
        savedStudy.setInstanceCount(savedStudy.getInstanceCount() + 1);
        if ((savedStudy.getStatus() == StudyStatus.REPORTED || savedStudy.getStatus() == StudyStatus.DELIVERED)
                && savedStudy.getImagesAfterReportAt() == null) {
            savedStudy.setImagesAfterReportAt(Instant.now());
            log.warn("Study {} got a new image after its report was signed", studyUid);
        }
        boolean mayBeReady = orderService.onImageReceived(savedStudy, scannerData(attrs), newStudy);
        if (mayBeReady && (savedStudy.getStatus() == StudyStatus.RECEIVED || savedStudy.getStatus() == StudyStatus.READY)) {
            markReady(savedStudy);
        } else {
            studyRepository.save(savedStudy);
        }
        return savedStudy;
    }

    private com.telerad.order.OrderService.ScannerData scannerData(Attributes attrs) {
        return new com.telerad.order.OrderService.ScannerData(attrs.getString(Tag.AccessionNumber),
                attrs.getString(Tag.PatientID), attrs.getString(Tag.PatientName),
                parseDate(attrs.getString(Tag.PatientBirthDate)), attrs.getString(Tag.Modality),
                parseDate(attrs.getString(Tag.StudyDate)));
    }

    /** Ready to read: status, SLA deadline, and the "study ready" notification the first time. */
    public void markReady(Study study) {
        boolean firstReady = study.getReadyAt() == null;
        study.setStatus(StudyStatus.READY);
        if (firstReady) {
            study.setReadyAt(Instant.now());
            slaService.applySlaDeadline(study);
        }
        studyRepository.save(study);
        if (firstReady) {
            Study ready = study;
            runAfterCommit(() -> notificationService.notifyStudyReady(ready));
        }
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private Patient upsertPatient(UUID tenantId, Attributes attrs) {
        String pid = Optional.ofNullable(attrs.getString(Tag.PatientID)).orElse("UNKNOWN");
        return patientRepository.findByTenantIdAndPatientId(tenantId, pid)
                .map(p -> {
                    if (p.isRegistered()) return p; // reception's demographics win over the header
                    p.setPatientName(attrs.getString(Tag.PatientName));
                    p.setSex(attrs.getString(Tag.PatientSex));
                    p.setBirthDate(parseDate(attrs.getString(Tag.PatientBirthDate)));
                    return patientRepository.save(p);
                })
                .orElseGet(() -> patientRepository.save(Patient.builder()
                        .tenantId(tenantId)
                        .patientId(pid)
                        .patientName(attrs.getString(Tag.PatientName))
                        .sex(attrs.getString(Tag.PatientSex))
                        .birthDate(parseDate(attrs.getString(Tag.PatientBirthDate)))
                        .build()));
    }

    private LocalDate parseDate(String raw) {
        if (raw == null || raw.length() < 8) return null;
        try {
            return LocalDate.parse(raw.substring(0, 8), DateTimeFormatter.BASIC_ISO_DATE);
        } catch (Exception e) {
            return null;
        }
    }

    /** First positive numeric value among the given DICOM tags, or null. */
    private static Double readPositiveDouble(Attributes attrs, int... tags) {
        for (int tag : tags) {
            if (!attrs.containsValue(tag)) continue;
            try {
                double v = attrs.getDouble(tag, Double.NaN);
                if (!Double.isNaN(v) && v > 0) return v;
            } catch (Exception ignored) {
                // fall through
            }
            try {
                String s = attrs.getString(tag);
                if (s != null && !s.isBlank()) {
                    double v = Double.parseDouble(s.trim().split("\\\\")[0]);
                    if (v > 0) return v;
                }
            } catch (Exception ignored) {
                // try next tag
            }
        }
        return null;
    }

    /** Encode the first {@code expectedLen} doubles of a multi-value tag as "a,b,c". */
    private static String encodeDoubles(Attributes attrs, int tag, int expectedLen) {
        if (!attrs.containsValue(tag)) return null;
        try {
            double[] arr = attrs.getDoubles(tag);
            if (arr == null || arr.length < expectedLen) return null;
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < expectedLen; i++) {
                if (Double.isNaN(arr[i])) return null;
                if (i > 0) sb.append(',');
                sb.append(arr[i]);
            }
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }
}
