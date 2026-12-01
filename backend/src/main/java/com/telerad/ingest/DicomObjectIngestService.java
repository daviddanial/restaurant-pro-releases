package com.telerad.ingest;

import com.telerad.common.StudyPriority;
import com.telerad.common.StudySource;
import com.telerad.storage.GzipVariantService;
import com.telerad.storage.ObjectStorageService;
import com.telerad.study.InstanceRepository;
import com.telerad.study.Study;
import com.telerad.study.StudyRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;
import org.dcm4che3.io.DicomInputStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.UUID;

/**
 * Shared DICOM byte → MinIO + upsert path used by portal upload and gateway ingest.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class DicomObjectIngestService {
    private final ObjectStorageService storage;
    private final IngestPublisher publisher;
    private final StudyRepository studyRepository;
    private final InstanceRepository instanceRepository;
    private final IngestWorker ingestWorker;

    public record IngestOneResult(
            String sopInstanceUid,
            String studyInstanceUid,
            String seriesInstanceUid,
            boolean duplicate,
            boolean stored,
            /** Images stored from this file: 1 (or 0 for a duplicate); an Enhanced file stores one per frame. */
            int imagesStored
    ) {
        public IngestOneResult(String sopInstanceUid, String studyInstanceUid, String seriesInstanceUid, boolean duplicate, boolean stored) {
            this(sopInstanceUid, studyInstanceUid, seriesInstanceUid, duplicate, stored, stored ? 1 : 0);
        }
    }

    @Transactional
    public IngestOneResult ingestBytes(
            UUID tenantId,
            byte[] data,
            StudySource source,
            StudyPriority priority,
            String publishSource
    ) throws Exception {
        Attributes attrs;
        String tsuid;
        try (DicomInputStream dis = new DicomInputStream(new ByteArrayInputStream(data))) {
            tsuid = GzipVariantService.fileTransferSyntax(dis);
            attrs = dis.readDataset(-1, -1);
        }
        String studyUid = attrs.getString(Tag.StudyInstanceUID);
        String seriesUid = attrs.getString(Tag.SeriesInstanceUID);
        String sopUid = attrs.getString(Tag.SOPInstanceUID);
        if (studyUid == null || seriesUid == null || sopUid == null) {
            throw new IllegalArgumentException("Missing Study/Series/SOP Instance UID");
        }

        if (EnhancedMultiframeSplitter.isEnhanced(attrs)) {
            List<byte[]> frames = null;
            try {
                frames = EnhancedMultiframeSplitter.split(attrs, tsuid);
            } catch (Exception e) {
                // A file the extractor cannot split is stored as received (as before), so nothing is lost.
                log.warn("Could not split Enhanced sop={}: {} — stored as received", sopUid, e.getMessage());
            }
            if (frames != null) return ingestEnhanced(tenantId, data, attrs, frames, source, priority, publishSource);
        }

        // An index-only row (image on the hospital server, no cloud copy yet) is not a duplicate.
        boolean duplicate = instanceRepository.findBySopInstanceUid(sopUid)
                .map(existing -> existing.getStorageKey() != null)
                .orElse(false);
        String key = tenantId + "/" + studyUid + "/" + seriesUid + "/" + sopUid + ".dcm";
        if (!duplicate) {
            storage.put(key, data, "application/dicom");
        }

        Study study = ingestWorker.upsertFromDataset(tenantId, key, attrs, tsuid, source);
        if (priority != null && priority != StudyPriority.ROUTINE) {
            study.setPriority(priority);
            studyRepository.save(study);
        }
        if (!duplicate) {
            // After commit: a worker that runs earlier sees no instance row and inserts a second copy.
            runAfterCommit(() -> publisher.publish(tenantId, key, studyUid, publishSource, null));
        }
        return new IngestOneResult(sopUid, studyUid, seriesUid, duplicate, !duplicate);
    }

    /**
     * Enhanced MR / CT / PET (one file holds the whole series): the viewer cannot show it, so it is split into classic
     * single-frame images (same series, pixel data unchanged) that are stored like any other image. The original file
     * is kept as received next to them ({@code …/<series>/enhanced/<sop>.dcm}).
     */
    private IngestOneResult ingestEnhanced(UUID tenantId, byte[] data, Attributes attrs, List<byte[]> frames,
                                           StudySource source, StudyPriority priority, String publishSource) throws Exception {
        String studyUid = attrs.getString(Tag.StudyInstanceUID);
        String seriesUid = attrs.getString(Tag.SeriesInstanceUID);
        String sopUid = attrs.getString(Tag.SOPInstanceUID);
        String originalKey = tenantId + "/" + studyUid + "/" + seriesUid + "/enhanced/" + sopUid + ".dcm";
        if (!storage.exists(originalKey)) {
            storage.put(originalKey, data, "application/dicom");
        }
        int stored = 0;
        for (byte[] frame : frames) {
            IngestOneResult one = ingestBytes(tenantId, frame, source, priority, publishSource);
            stored += one.imagesStored();
        }
        log.info("Enhanced {} sop={} split into {} images ({} new)", attrs.getString(Tag.SOPClassUID), sopUid, frames.size(), stored);
        return new IngestOneResult(sopUid, studyUid, seriesUid, stored == 0, stored > 0, stored);
    }

    /**
     * Index one instance kept on a hospital server: the cloud gets the study/series/instance rows
     * from the DICOM header (no pixel data is sent) but no file. The file can be uploaded later
     * through {@link #ingestBytes}, which fills in the storage key of the same row.
     */
    @Transactional
    public IngestOneResult indexHeader(UUID tenantId, byte[] header) throws Exception {
        Attributes attrs;
        String tsuid;
        try (DicomInputStream dis = new DicomInputStream(new ByteArrayInputStream(header))) {
            tsuid = GzipVariantService.fileTransferSyntax(dis);
            attrs = dis.readDataset(-1, -1);
        }
        String studyUid = attrs.getString(Tag.StudyInstanceUID);
        String seriesUid = attrs.getString(Tag.SeriesInstanceUID);
        String sopUid = attrs.getString(Tag.SOPInstanceUID);
        if (studyUid == null || seriesUid == null || sopUid == null) {
            throw new IllegalArgumentException("Missing Study/Series/SOP Instance UID");
        }
        boolean known = instanceRepository.findBySopInstanceUid(sopUid).isPresent();
        ingestWorker.upsertFromDataset(tenantId, null, attrs, tsuid, StudySource.GATEWAY);
        return new IngestOneResult(sopUid, studyUid, seriesUid, known, false);
    }

    private static void runAfterCommit(Runnable action) {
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
}
